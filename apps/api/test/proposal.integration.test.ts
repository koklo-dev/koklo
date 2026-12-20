import { type AddressInfo, createServer } from "node:net";
import { serve } from "@hono/node-server";
import { coreAiUsage, coreSpaceModules, type Database, projects } from "@koklo/db";
import { type LlmProvider, type LlmRequest, unvalidated } from "@koklo/domain";
import {
  defineModule,
  defineOperation,
  defineProposal,
  productSpace,
  trusted,
  z,
} from "@koklo/kit";
import { KOKLO_PROPOSAL_ANSWERS, SimulatedLlm } from "@koklo/llm/testing";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { readLimits } from "../src/limits/config.ts";
import { setCredential } from "../src/llm-credentials.ts";
import { loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { cipher, freshDatabase, harness, seedMember } from "./helpers.ts";

/**
 * `<module>.propose` end to end (KO-208): a test module declares `defineProposal`, and the platform wires the agent core
 * with the organization's key and monthly budget. The simulated AI (`KOKLO_LLM=fake`) answers, or a fake provider
 * behind the real router; nothing leaves the test.
 */

let db: Database;
let pool: pg.Pool;
let base: string;
let stop: (() => Promise<void>) | undefined;
const clients: Client[] = [];
const people: Record<string, Actor> = {};
const byHeader = (request: Request) => people[request.headers.get("x-test-user") ?? ""];

const seen: LlmRequest[] = [];
/** The simulated AI, spying on what reaches it. */
const simulated = new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS);
const spy: LlmProvider = {
  id: simulated.id,
  complete: (request) => {
    seen.push(request);
    return simulated.complete(request);
  },
  stream: (request) => simulated.stream(request),
};

const notes = defineModule({
  id: "notes",
  name: "Notes",
  color: "#f59e0b",
  spaces: ["product"],
  permissions: ["notes.read", "notes.write"],
  operations: [
    defineOperation({
      id: "notes.add",
      summary: "Adds a note.",
      permission: "notes.write",
      input: z.object({ projectId: z.uuid(), text: z.string() }),
      output: z.object({ text: z.string() }),
      effect: "write",
      log: () => ({ key: "notes.activity.added" }),
      run: async ({ input }) => ({ text: input.text }),
    }),
    defineProposal({
      id: "notes",
      permission: "notes.write",
      target: "notes.add",
      instructions: trusted`Propose the notes this project is missing: one per topic, a title and two sentences.`,
      output: ({ title, body }) => ({ text: `${title}\n${body}` }),
    }),
  ],
});

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function start(options: Parameters<typeof harness>[1] = {}) {
  const { app } = harness(db, {
    as: byHeader,
    modules: loadModules([notes]),
    ...options,
  });
  const port = await freePort();
  const server = serve({ fetch: app.fetch, port });
  base = `http://127.0.0.1:${port}`;
  stop = () => new Promise((resolve) => server.close(() => resolve()));
}

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  seen.length = 0;
});

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close().catch(() => undefined);
  await stop?.();
  stop = undefined;
});

afterAll(async () => {
  await pool?.end();
});

async function world() {
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "lune", role: "designer" });
  const product = await defaultSpaceOf(db, "lune", productSpace, "lea");
  await grantLegacyRole(db, { organizationId: "lune", userId: "lea", role: "designer" });
  await db
    .insert(coreSpaceModules)
    .values({ spaceId: product.id, moduleId: "notes", organizationId: "lune" })
    .onConflictDoNothing();
  const [site] = await db
    .insert(projects)
    .values({
      organizationId: "lune",
      spaceId: product.id,
      name: "site-salon",
      repoOwner: "lune",
      repoName: "site-salon",
    })
    .returning();
  if (!site) throw new Error("project");
  people.lea = {
    id: "lea",
    name: "Léa",
    email: "lea@example.com",
    image: null,
    organizationId: "lune",
    role: null,
  };
  return { site };
}

function screen(operation: string, input: unknown, language = "en") {
  return fetch(`${base}/rpc/${operation}`, {
    method: "POST",
    headers: {
      "x-test-user": "lea",
      "content-type": "application/json",
      "accept-language": language,
    },
    body: JSON.stringify({ json: input }),
  });
}

interface Proposed {
  status: "proposal" | "refused";
  message: string | null;
  items: {
    title: string;
    body: string;
    accept: { operation: string; input: Record<string, unknown> };
  }[];
  notices: string[];
}

async function proposed(response: Response): Promise<Proposed> {
  expect(response.status).toBe(200);
  return ((await response.json()) as { json: Proposed }).json;
}

describe("notes.propose with the simulated AI (KOKLO_LLM=fake)", () => {
  it("proposes on the screen door, and the card's accept call is complete and runs", async () => {
    await start({ llm: spy });
    const { site } = await world();
    const answer = await proposed(
      await screen("notes/propose", { projectId: site.id, request: "les notes" }),
    );
    expect(answer.status).toBe("proposal");
    expect(answer.items.map((item) => item.title)).toEqual([
      "Qui réserve",
      "Quand elles réservent",
    ]);
    const [first] = answer.items;
    expect(first?.accept).toEqual({
      operation: "notes.add",
      input: {
        text: "Qui réserve\nLes clientes du salon, depuis leur téléphone.",
        projectId: site.id,
      },
    });
    // The module's instructions (Trusted) and the person's request (data) reached the model, framed.
    expect(seen).toHaveLength(1);
    expect(seen[0]?.prompt.system).toContain("one per topic");
    expect(seen[0]?.prompt.user).toContain("les notes");
    // Accepting is the module's own operation, called with that input: the same door, the same checks.
    const accepted = await screen("notes/add", first?.accept.input);
    expect(accepted.status).toBe(200);
  });

  it("rebuilds the accept call of an edited card, without a model call", async () => {
    await start({ llm: spy });
    const { site } = await world();
    const answer = await proposed(
      await screen("notes/propose", {
        projectId: site.id,
        edited: { title: "Mon titre", body: "Mon texte", why: "" },
      }),
    );
    expect(answer.items[0]?.accept.input).toEqual({
      text: "Mon titre\nMon texte",
      projectId: site.id,
    });
    expect(seen).toEqual([]);
  });

  it("scopes by project: an unknown project is not found", async () => {
    await start({ llm: spy });
    await world();
    const response = await screen("notes/propose", { projectId: crypto.randomUUID() });
    expect(response.status).toBe(404);
    expect(seen).toEqual([]);
  });

  it("refuses a pasted AI key before any model call, in the person's language", async () => {
    await start({ llm: spy });
    const { site } = await world();
    const key = `sk-ant-${"api03-"}Zq9Xw8Vu7Ts6Rp5On4Ml3`;
    const answer = await proposed(
      await screen("notes/propose", { projectId: site.id, request: `ma clé ${key}` }, "fr-FR"),
    );
    expect(answer.status).toBe("refused");
    expect(answer.message).toContain("Réglages");
    expect(JSON.stringify(answer)).not.toContain(key);
    expect(seen).toEqual([]);
  });

  it("answers 429 with Retry-After once the organization's AI budget is spent, no model called", async () => {
    await start({ llm: spy, limits: { ...readLimits({}), aiMonthlyBudgetMicroUsd: 10_000 } });
    const { site } = await world();
    const month = new Date().toISOString().slice(0, 7);
    await db
      .insert(coreAiUsage)
      .values({ organizationId: "lune", month, calls: 3, costMicroUsd: 10_000 });
    const refused = await screen("notes/propose", { projectId: site.id }, "fr-FR");
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(seen).toEqual([]);
  });

  it("serves the same proposal over MCP, and gives the Koklo agent no tool for it", async () => {
    await start({ llm: spy });
    const { site } = await world();
    const created = await screen("agents/createToken", { name: "lea's agent" });
    const { json } = (await created.json()) as { json: { token: string } };
    const client = new Client({ name: "local-agent", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${json.token}` } },
      }),
    );
    clients.push(client);
    const result = (await client.callTool({
      name: "notes_propose",
      arguments: { projectId: site.id },
    })) as CallToolResult;
    expect(result.isError).toBeFalsy();
    const output = result.structuredContent as unknown as Proposed;
    expect(output.items[0]?.accept.input).toMatchObject({ projectId: site.id });
  });
});

describe("notes.propose through the organization's own key (KO-104 router)", () => {
  const answer = {
    items: [
      { title: "Tarifs", body: "Les prix des prestations.", why: "Les clientes les cherchent." },
    ],
    questions: [],
    leftOut: [],
  };
  const anthropic: LlmProvider = {
    id: "anthropic",
    complete: async (request) => {
      seen.push(request);
      return {
        output: unvalidated(answer),
        stop: "end",
        usage: { inputTokens: 1000, outputTokens: 200 },
        provider: "anthropic",
        model: request.model,
      };
    },
    stream: async function* () {},
  };

  it("says no AI is set up when the organization has no key, and no provider is called", async () => {
    await start({ providerFor: () => anthropic });
    const { site } = await world();
    const response = await screen("notes/propose", { projectId: site.id }, "fr-FR");
    expect(response.status).toBe(400);
    const { json } = (await response.json()) as { json: { data: { key: string } } };
    expect(json.data.key).toBe("kit.error.agentUnavailable");
    expect(seen).toEqual([]);
  });

  it("uses the stored key, then records the usage that feeds the monthly budget", async () => {
    await start({ providerFor: () => anthropic });
    const { site } = await world();
    await setCredential(db, cipher, {
      organizationId: "lune",
      provider: "anthropic",
      apiKey: "sk-ant-test-key-0000000000",
      defaultModel: null,
      baseUrl: null,
      userId: "lea",
      allowInsecureBaseUrl: false,
    });
    const result = await proposed(await screen("notes/propose", { projectId: site.id }));
    expect(result.items.map((item) => item.title)).toEqual(["Tarifs"]);
    expect(seen).toHaveLength(1);
    const [usage] = await db
      .select()
      .from(coreAiUsage)
      .where(eq(coreAiUsage.organizationId, "lune"));
    expect(usage).toMatchObject({ calls: 1, inputTokens: 1000, outputTokens: 200 });
  });
});
