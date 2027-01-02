import { type AddressInfo, createServer } from "node:net";
import { serve } from "@hono/node-server";
import { coreAiUsage, coreRateLimits, coreSpaceModules, type Database, projects } from "@koklo/db";
import {
  framePrompt,
  type LlmProvider,
  type LlmRequest,
  llmCredential,
  trusted,
  unvalidated,
} from "@koklo/domain";
import {
  createTranslator,
  defineModule,
  defineOperation,
  kitMessages,
  productSpace,
  z,
} from "@koklo/kit";
import { budgetedProvider } from "@koklo/llm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { aiBudgetOf, pgAiUsageMeter } from "../src/limits/ai-usage-meter.ts";
import { authRouteGroupOf, clientAddressOf } from "../src/limits/auth-limits.ts";
import { type Limits, readLimits } from "../src/limits/config.ts";
import { pgRateLimitStore } from "../src/limits/rate-limit-store.ts";
import { loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, seedMember } from "./helpers.ts";

let db: Database;
let pool: pg.Pool;
let base: string;
let stop: (() => Promise<void>) | undefined;
const clients: Client[] = [];

const people: Record<string, Actor> = {};
const byHeader = (request: Request) => people[request.headers.get("x-test-user") ?? ""];

/** A ceiling of one cent a month, already spent by the organization in the AI budget test. */
const CAP_MICRO_USD = 10_000;

/** A provider that counts its calls: none may happen once the organization is over its budget. */
const providerCalls: LlmRequest[] = [];
const provider: LlmProvider = {
  id: "anthropic",
  complete: async (request) => {
    providerCalls.push(request);
    return {
      output: unvalidated("Une proposition"),
      stop: "end",
      usage: { inputTokens: 10, outputTokens: 10 },
      provider: "anthropic",
      model: request.model,
    };
  },
  stream: async function* () {},
};

const proposalRequest: LlmRequest = {
  model: "claude-sonnet-5-5",
  credential: llmCredential("sk-ant-test-0000"),
  prompt: framePrompt({
    instructions: trusted`Propose a title.`,
    data: [],
    nonce: "N0nceDeTest9876Zq",
  }),
  output: { kind: "text" },
  budget: { maxOutputTokens: 100, timeoutMs: 1000, maxPromptChars: 1000, maxCostMicroUsd: 1000 },
  trace: { purpose: "idea-propose", correlationId: "test-0001" },
};

/** The idea module of a later sprint, reduced to what this ticket needs: a read, and a proposal asked to Koklo. */
const idea = defineModule({
  id: "idea",
  name: "Idea",
  color: "#f59e0b",
  spaces: ["product"],
  permissions: ["idea.read", "idea.write"],
  operations: [
    defineOperation({
      id: "idea.read",
      summary: "Reads the idea of a project.",
      permission: "idea.read",
      input: z.object({ projectId: z.uuid() }),
      output: z.object({ projectId: z.uuid() }),
      effect: "read",
      run: async ({ input }) => ({ projectId: input.projectId }),
    }),
    defineOperation({
      id: "idea.overview",
      summary: "Reads the idea of a project through idea.read, twice.",
      permission: "idea.read",
      input: z.object({ projectId: z.uuid() }),
      output: z.object({ reads: z.number() }),
      effect: "read",
      run: async ({ input, ctx }) => {
        await ctx.call("idea.read", input);
        await ctx.call("idea.read", input);
        return { reads: 2 };
      },
    }),
    defineOperation({
      id: "idea.proposeTitle",
      summary: "Asks Koklo to propose a title for the idea.",
      permission: "idea.read",
      input: z.object({ projectId: z.uuid() }),
      output: z.object({ title: z.string() }),
      effect: "read",
      run: async ({ ctx }) => {
        const ai = budgetedProvider(provider, ctx.organizationId, aiBudgetOf(db, CAP_MICRO_USD));
        const response = await ai.complete(proposalRequest);
        return { title: String(response.output) };
      },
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

/** Limits small enough to reach in a test; the others stay at their defaults. */
function limits(overrides: Partial<Limits>): Limits {
  return { ...readLimits({}), ...overrides };
}

async function start(overrides: Partial<Limits>) {
  const { app } = harness(db, {
    as: byHeader,
    modules: loadModules([idea]),
    limits: limits(overrides),
  });
  const port = await freePort();
  const server = serve({ fetch: app.fetch, port });
  base = `http://127.0.0.1:${port}`;
  stop = () => new Promise((resolve) => server.close(() => resolve()));
}

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  providerCalls.length = 0;
});

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close().catch(() => undefined);
  await stop?.();
  stop = undefined;
});

afterAll(async () => {
  await pool?.end();
});

/** Agence Lune: Awa (Owner) and Léa (Designer), the idea module enabled in the product space. */
async function world() {
  await seedMember(db, { id: "awa", name: "Awa" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "lune", role: "designer" });
  const product = await defaultSpaceOf(db, "lune", productSpace, "awa");
  await grantLegacyRole(db, { organizationId: "lune", userId: "awa", role: "owner" });
  await grantLegacyRole(db, { organizationId: "lune", userId: "lea", role: "designer" });
  await db
    .insert(coreSpaceModules)
    .values({ spaceId: product.id, moduleId: "idea", organizationId: "lune" })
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
  for (const id of ["awa", "lea"]) {
    people[id] = {
      id,
      name: id,
      email: `${id}@example.com`,
      image: null,
      organizationId: "lune",
      role: null,
    };
  }
  return { site };
}

/** A call on the screen door, as the browser sends it. */
function screen(user: string, operation: string, input: unknown, language = "en") {
  return fetch(`${base}/rpc/${operation}`, {
    method: "POST",
    headers: {
      "x-test-user": user,
      "content-type": "application/json",
      "accept-language": language,
    },
    body: JSON.stringify({ json: input }),
  });
}

interface RpcFailure {
  readonly json: { readonly code: string; readonly data: { key: string; params: object } };
}

async function agent(user: string): Promise<Client> {
  const created = await screen(user, "agents/createToken", { name: `${user}'s agent` });
  const { json } = (await created.json()) as { json: { token: string } };
  const client = new Client({ name: "looping-agent", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${json.token}` } },
    }),
  );
  clients.push(client);
  return client;
}

const translator = createTranslator([kitMessages]);

describe("rate limits on the three doors (KO-026)", () => {
  it("stops an agent token looping on idea.read with a retry delay, and Awa is not slowed down", async () => {
    await start({ agentToken: { limit: 3, windowSeconds: 60 } });
    const { site } = await world();
    const lea = await agent("lea");
    const read = async () =>
      (await lea.callTool({
        name: "idea_read",
        arguments: { projectId: site.id },
      })) as CallToolResult;

    for (let call = 0; call < 3; call += 1) expect((await read()).isError).toBeFalsy();
    const refused = await read();
    expect(refused.isError).toBe(true);
    const error = (refused.structuredContent as { error: Record<string, unknown> }).error;
    expect(error).toMatchObject({ code: "RATE_LIMITED", key: "kit.error.rateLimited" });
    const seconds = error.retryAfterSeconds as number;
    expect(seconds).toBeGreaterThan(0);
    expect(seconds).toBeLessThanOrEqual(60);
    expect(error.params).toEqual({ seconds });
    expect(refused.content).toEqual([
      expect.objectContaining({ text: expect.stringContaining(`${seconds} seconds`) }),
    ]);

    // Awa, of the same organization, and Léa herself on the screen keep their pace.
    for (const user of ["awa", "awa", "lea"]) {
      expect((await screen(user, "idea/read", { projectId: site.id })).status).toBe(200);
    }
    // The refused call was not counted against the organization.
    const [organization] = await db
      .select()
      .from(coreRateLimits)
      .where(eq(coreRateLimits.key, "organization:lune"));
    expect(organization?.hits).toBe(1 + 3 + 3);
  });

  it("counts the door's call only, not the operations it calls in turn (KO-1280)", async () => {
    await start({ person: { limit: 2, windowSeconds: 60 } });
    const { site } = await world();
    expect((await screen("awa", "idea/overview", { projectId: site.id })).status).toBe(200);
    expect((await screen("awa", "idea/overview", { projectId: site.id })).status).toBe(200);
    expect((await screen("awa", "idea/overview", { projectId: site.id })).status).toBe(429);
    const [person] = await db
      .select()
      .from(coreRateLimits)
      .where(eq(coreRateLimits.key, "person:awa"));
    expect(person?.hits).toBe(3);
  });

  it("answers the screen with HTTP 429, Retry-After and a translated message key", async () => {
    await start({ person: { limit: 2, windowSeconds: 60 } });
    const { site } = await world();
    await screen("awa", "idea/read", { projectId: site.id });
    await screen("awa", "idea/read", { projectId: site.id });
    const refused = await screen("awa", "idea/read", { projectId: site.id }, "fr-FR");
    expect(refused.status).toBe(429);
    const seconds = Number(refused.headers.get("retry-after"));
    expect(seconds).toBeGreaterThan(0);
    const { json } = (await refused.json()) as RpcFailure;
    expect(json.code).toBe("TOO_MANY_REQUESTS");
    expect(json.data).toEqual({ key: "kit.error.rateLimited", params: { seconds } });
    expect(translator.forLocale("fr-FR")(json.data.key, { seconds })).toContain("Réessayez");
  });

  it("limits an organization as a whole when every person stays within their own limit", async () => {
    await start({ organization: { limit: 2, windowSeconds: 60 } });
    const { site } = await world();
    expect((await screen("awa", "idea/read", { projectId: site.id })).status).toBe(200);
    expect((await screen("lea", "idea/read", { projectId: site.id })).status).toBe(200);
    expect((await screen("lea", "idea/read", { projectId: site.id })).status).toBe(429);
  });
});

describe("stricter limits on sign-in, email code and invitation routes (KO-026)", () => {
  it("refuses a flood of sign-in links from one address with 429, and lets another address in", async () => {
    await start({ auth: { limit: 2, windowSeconds: 900 } });
    const signIn = (address: string) =>
      fetch(`${base}/api/auth/sign-in/magic-link`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": address,
          "accept-language": "fr",
          origin: "http://koklo.test",
        },
        body: JSON.stringify({ email: "lea@example.com" }),
      });
    expect((await signIn("203.0.113.7")).status).toBe(200);
    expect((await signIn("203.0.113.7")).status).toBe(200);
    const refused = await signIn("203.0.113.7");
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    const body = (await refused.json()) as { code: string; message: string; key: string };
    expect(body).toMatchObject({ code: "RATE_LIMITED", key: "kit.error.rateLimited" });
    expect(body.message).toContain("Réessayez");
    expect((await signIn("198.51.100.4")).status).toBe(200);
  });

  it("guards sign-in, email code and invitation routes, and nothing else", () => {
    expect(authRouteGroupOf("/api/auth/sign-in/magic-link")).toBe("sign-in");
    // The code typed on another device is guessed like a link: it shares the sign-in limit (KO-101).
    expect(authRouteGroupOf("/api/auth/sign-in/email-otp")).toBe("sign-in");
    expect(authRouteGroupOf("/api/auth/sign-in/social")).toBe("sign-in");
    expect(authRouteGroupOf("/api/auth/magic-link/verify")).toBe("email-code");
    expect(authRouteGroupOf("/api/auth/organization/invite-member")).toBe("invitation");
    expect(authRouteGroupOf("/api/auth/organization/accept-invitation")).toBe("invitation");
    expect(authRouteGroupOf("/api/auth/get-session")).toBeUndefined();
    expect(authRouteGroupOf("/rpc/idea/read")).toBeUndefined();
    const request = (forwarded?: string) =>
      new Request("http://koklo.test/", {
        headers: forwarded ? { "x-forwarded-for": forwarded } : {},
      });
    expect(clientAddressOf(request("10.0.0.1, 203.0.113.7"), "127.0.0.1")).toBe("203.0.113.7");
    expect(clientAddressOf(request(), "127.0.0.1")).toBe("127.0.0.1");
    expect(clientAddressOf(request(), undefined)).toBe("unknown");
  });
});

describe("the monthly AI budget of an organization (KO-026)", () => {
  it("shows a translated message and calls no provider once the organization is over its ceiling", async () => {
    await start({ aiMonthlyBudgetMicroUsd: CAP_MICRO_USD });
    const { site } = await world();
    const month = new Date().toISOString().slice(0, 7);
    await db
      .insert(coreAiUsage)
      .values({ organizationId: "lune", month, calls: 3, costMicroUsd: CAP_MICRO_USD });

    const refused = await screen("lea", "idea/proposeTitle", { projectId: site.id }, "fr-FR");
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    const { json } = (await refused.json()) as RpcFailure;
    expect(json.data.key).toBe("kit.error.aiBudgetReached");
    expect(translator.forLocale("fr-FR")(json.data.key)).toBe(
      "Votre organisation a atteint son budget IA du mois. Koklo pourra de nouveau proposer le mois prochain.",
    );
    expect(translator.forLocale("en")(json.data.key)).toContain("AI budget");
    expect(providerCalls).toEqual([]);
  });

  it("records each call's usage, which feeds the next check", async () => {
    await start({ aiMonthlyBudgetMicroUsd: CAP_MICRO_USD });
    const { site } = await world();
    const proposed = await screen("lea", "idea/proposeTitle", { projectId: site.id });
    expect(proposed.status).toBe(200);
    expect(providerCalls).toHaveLength(1);
    const meter = pgAiUsageMeter(db);
    const spent = (await meter.month("lune")).costMicroUsd;
    expect(spent).toBeGreaterThan(0);
    await meter.record({
      organizationId: "lune",
      provider: "anthropic",
      inputTokens: 1,
      outputTokens: 1,
      costMicroUsd: CAP_MICRO_USD,
    });
    const [row] = await db.select().from(coreAiUsage);
    expect(row).toMatchObject({ calls: 2, inputTokens: 11, outputTokens: 11 });
    expect((await screen("lea", "idea/proposeTitle", { projectId: site.id })).status).toBe(429);
    expect(providerCalls).toHaveLength(1);
  });

  it("marks the 80 % warning once a month", async () => {
    await world();
    const meter = pgAiUsageMeter(db);
    expect(await meter.month("lune")).toEqual({ costMicroUsd: 0, warnedThisMonth: false });
    expect(await meter.markCapWarned("lune")).toBe(true);
    expect(await meter.markCapWarned("lune")).toBe(false);
    expect((await meter.month("lune")).warnedThisMonth).toBe(true);
  });
});

describe("the PostgreSQL rate limit store (KO-026)", () => {
  it("starts a new window once the previous one is over, and a limit of 0 is off", async () => {
    const store = pgRateLimitStore(db);
    const rule = { limit: 1, windowSeconds: 60 };
    expect(await store.hit("person:awa", rule)).toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect((await store.hit("person:awa", rule)).allowed).toBe(false);
    await db
      .update(coreRateLimits)
      .set({ windowStartedAt: new Date(Date.now() - 61_000) })
      .where(eq(coreRateLimits.key, "person:awa"));
    expect((await store.hit("person:awa", rule)).allowed).toBe(true);
    for (let call = 0; call < 5; call += 1) {
      expect((await store.hit("person:awa", { limit: 0, windowSeconds: 60 })).allowed).toBe(true);
    }
  });

  it("reads its limits from the environment, with small-instance defaults", () => {
    expect(readLimits({})).toMatchObject({
      person: { limit: 300, windowSeconds: 60 },
      agentToken: { limit: 120, windowSeconds: 60 },
      organization: { limit: 1200, windowSeconds: 60 },
      auth: { limit: 20, windowSeconds: 900 },
      authEmailAddress: { limit: 5, windowSeconds: 3600 },
      invitationsPerOrganization: { limit: 100, windowSeconds: 86_400 },
      aiKeyChecks: { limit: 10, windowSeconds: 60 },
      aiKeyChecksConcurrent: 2,
      functionalRuns: { limit: 10, windowSeconds: 3600 },
      functionalRunsActive: 3,
      aiMonthlyBudgetMicroUsd: undefined,
    });
    const custom = readLimits({
      KOKLO_RATE_LIMIT_AGENT_TOKEN_PER_MINUTE: "10",
      KOKLO_RATE_LIMIT_AUTH_PER_15_MINUTES: "0",
      KOKLO_AI_MONTHLY_BUDGET_USD: "25.5",
      KOKLO_RATE_LIMIT_AI_KEY_CHECKS_PER_MINUTE: "3",
      KOKLO_AI_KEY_CHECKS_CONCURRENT: "1",
    });
    expect(custom.aiKeyChecks.limit).toBe(3);
    expect(custom.aiKeyChecksConcurrent).toBe(1);
    expect(custom.agentToken.limit).toBe(10);
    expect(custom.auth.limit).toBe(0);
    expect(custom.aiMonthlyBudgetMicroUsd).toBe(25_500_000);
    expect(() => readLimits({ KOKLO_RATE_LIMIT_PERSON_PER_MINUTE: "lots" })).toThrow(
      "KOKLO_RATE_LIMIT_PERSON_PER_MINUTE",
    );
    expect(() => readLimits({ KOKLO_AI_MONTHLY_BUDGET_USD: "-1" })).toThrow(
      "KOKLO_AI_MONTHLY_BUDGET_USD",
    );
  });
});
