import {
  coreActivity,
  coreAgentConfirmations,
  coreAgentConversations,
  coreAgentMessages,
  coreAiUsage,
  type Database,
  projects,
} from "@koklo/db";
import { example, exampleMessages } from "@koklo/example";
import { idea, ideaMessages } from "@koklo/idea";
import { productSpace } from "@koklo/kit";
import {
  ScriptedConversationProvider,
  SimulatedLlm,
  STOPPABLE_STEP_TOKENS,
  simulatedConversationModel,
  stoppableConversationModel,
  thinkingConversationModel,
} from "@koklo/llm/testing";
import { eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { readLimits } from "../src/limits/config.ts";
import { setCredential } from "../src/llm-credentials.ts";
import { loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { cipher, freshDatabase, type Harness, harness, seedMember } from "./helpers.ts";

/**
 * Talking to Koklo (KO-206) on the app's real wiring over Postgres, with the simulated AI (`KOKLO_LLM=fake`): the streamed
 * answer, Koklo working on the page the person has open, the person's own conversations (nobody else's), the refusal of a
 * pasted AI key (ADR 0012), the organization's AI budget, a confirmation card for an irreversible operation, and the
 * list of conversations in batches of 20.
 */

let db: Database;
let pool: pg.Pool;
let app: Harness["app"];
const people: Record<string, Actor> = {};
let modelRuns = 0;
const KEY = `sk-ant-${"api03-"}Zq9Xw8Vu7Ts6Rp5On4Ml3`;

const modules = loadModules([idea, example]);

async function start(cap?: number, extra: Parameters<typeof harness>[1] = {}) {
  ({ app } = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    modules,
    messages: [ideaMessages, exampleMessages],
    llm: new SimulatedLlm(),
    conversationModel: () => {
      modelRuns += 1;
      return simulatedConversationModel();
    },
    ...(cap === undefined ? {} : { limits: { ...readLimits({}), aiMonthlyBudgetMicroUsd: cap } }),
    ...extra,
  }));
}

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  modelRuns = 0;
});

afterAll(async () => {
  await pool?.end();
});

/** Awa and Léa own the Lune agency; Théo belongs to another agency. */
async function world() {
  await seedMember(db, { id: "awa", name: "Awa" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "theo", name: "Théo" }, { id: "autre", role: "owner" });
  const product = await defaultSpaceOf(db, "lune", productSpace, "awa");
  await grantLegacyRole(db, { organizationId: "lune", userId: "awa", role: "owner" });
  await grantLegacyRole(db, { organizationId: "lune", userId: "lea", role: "owner" });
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
  for (const [id, organizationId] of [
    ["awa", "lune"],
    ["lea", "lune"],
    ["theo", "autre"],
  ] as const) {
    people[id] = {
      id,
      name: id,
      email: `${id}@example.com`,
      image: null,
      organizationId,
      role: null,
    };
  }
  return site.id;
}

const headersOf = (user: string, language = "en") => ({
  "x-test-user": user,
  "content-type": "application/json",
  "accept-language": language,
});

async function rpc<T>(user: string, operation: string, input: unknown, language = "en") {
  const response = await app.request(`/rpc/${operation.replace(".", "/")}`, {
    method: "POST",
    headers: headersOf(user, language),
    body: JSON.stringify({ json: input }),
  });
  const body = (await response.json()) as { json: T & { code?: string; data?: { key?: string } } };
  return { status: response.status, body: body.json, headers: response.headers };
}

/** The text an answer streamed: the `text-delta` events of the UI message protocol, joined. */
async function streamedTextOf(response: Response): Promise<string> {
  const raw = await response.text();
  return raw
    .split("\n")
    .filter((line) => line.startsWith("data: ") && line !== "data: [DONE]")
    .map((line) => JSON.parse(line.slice(6)) as { type: string; delta?: string })
    .filter((event) => event.type === "text-delta")
    .map((event) => event.delta)
    .join("");
}

function chat(
  user: string,
  body: Record<string, unknown>,
  language = "en",
  init: RequestInit = {},
) {
  return app.request("/api/koklo/chat", {
    method: "POST",
    headers: headersOf(user, language),
    body: JSON.stringify(body),
    ...init,
  });
}

async function keyForLune() {
  await setCredential(db, cipher, {
    organizationId: "lune",
    provider: "anthropic",
    apiKey: "sk-ant-test-key-0000000000",
    defaultModel: null,
    baseUrl: null,
    userId: "awa",
    allowInsecureBaseUrl: false,
  });
}

async function writePage(user: string, projectId: string, page: string, contentMd: string) {
  const read = await rpc<{ pages: { id: string; version: number | null }[] }>(user, "idea.get", {
    projectId,
  });
  const baseVersion = read.body.pages.find((entry) => entry.id === page)?.version ?? null;
  return rpc(user, "idea.updatePage", { projectId, page, contentMd, baseVersion });
}

const pageText = async (user: string, projectId: string, page: string) =>
  (
    await rpc<{ pages: { id: string; contentMd: string }[] }>(user, "idea.get", { projectId })
  ).body.pages.find((entry) => entry.id === page)?.contentMd;

describe("Koklo works on the page the person has open (KO-206)", () => {
  it("rephrases Pour qui, and only that page, as the person, through their agent", async () => {
    await start();
    const projectId = await world();
    await writePage("awa", projectId, "besoin", "Réserver en ligne.");
    await writePage("awa", projectId, "pour-qui", "Les clientes du salon.");

    const response = await chat("awa", {
      projectId,
      message: "Please rephrase this page",
      context: { app: "idea", route: "/pour-qui", page: "Pour qui" },
    });

    expect(response.status).toBe(200);
    const conversationId = response.headers.get("x-koklo-conversation");
    expect(await streamedTextOf(response)).toBe('I rephrased the "pour-qui" page.');
    expect(await pageText("awa", projectId, "pour-qui")).toBe("Rephrased : Les clientes du salon.");
    // The other pages were not touched.
    expect(await pageText("awa", projectId, "besoin")).toBe("Réserver en ligne.");
    // The write is Awa's, through her agent (the log says "Koklo" on Koklo's door).
    const logged = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "idea.updatePage"));
    expect(logged.some((entry) => entry.door === "agent" && entry.userId === "awa")).toBe(true);

    // The exchange is kept: the person's words, then Koklo's answer with the operations it called.
    const stored = await rpc<{
      messages: { role: string; text: string; parts: { type: string }[] }[];
    }>("awa", "koklo.listMessages", { projectId, conversationId });
    expect(stored.body.messages.map((message) => message.role)).toEqual(["user", "assistant"]);
    expect(stored.body.messages[1]?.text).toBe('I rephrased the "pour-qui" page.');
    expect(
      stored.body.messages[1]?.parts.some((part) => part.type === "tool-idea_updatePage"),
    ).toBe(true);
    const [conversation] = await db.select().from(coreAgentConversations);
    expect(conversation?.title).toBe("Please rephrase this page");
    expect(conversation?.context).toMatchObject({ app: "idea", route: "/pour-qui" });
  });

  it("does not touch a page when the person is not on one: Koklo just answers", async () => {
    await start();
    const projectId = await world();
    await writePage("awa", projectId, "besoin", "Réserver en ligne.");
    const response = await chat("awa", { projectId, message: "rephrase it" });
    expect(await streamedTextOf(response)).toBe("Simulated Koklo: rephrase it");
    expect(await pageText("awa", projectId, "besoin")).toBe("Réserver en ligne.");
  });

  it("answers in the person's language", async () => {
    await start();
    const projectId = await world();
    const response = await chat("awa", { projectId, message: "Bonjour" }, "fr-FR");
    expect(await streamedTextOf(response)).toBe("Koklo simulé : Bonjour");
  });
});

describe("the person's own conversations (KO-206)", () => {
  it("never shows, reads or continues someone else's conversation", async () => {
    await start();
    const projectId = await world();
    const first = await chat("awa", { projectId, message: "Hello, this is private" });
    const conversationId = first.headers.get("x-koklo-conversation") as string;
    await first.text();

    // Léa has the same project and the same role, and still finds nothing.
    const listed = await rpc<{ conversations: unknown[] }>("lea", "koklo.listConversations", {
      projectId,
    });
    expect(listed.body.conversations).toEqual([]);
    const read = await rpc("lea", "koklo.listMessages", { projectId, conversationId });
    expect(read.status).toBe(404);
    const continued = await chat("lea", { projectId, conversationId, message: "Me too" });
    expect(continued.status).toBe(404);
    const asked = await rpc("lea", "koklo.ask", { projectId, conversationId, message: "Me too" });
    expect(asked.status).toBe(404);
    // Nothing was added to Awa's conversation.
    const messages = await db.select().from(coreAgentMessages);
    expect(messages).toHaveLength(2);
    // Someone from another organization cannot reach the project at all.
    const outsider = await rpc("theo", "koklo.listConversations", { projectId });
    expect(outsider.status).toBe(404);
    const outsiderChat = await chat("theo", { projectId, message: "Hi" });
    expect(outsiderChat.status).toBe(404);
    // Awa still reads her own.
    const own = await rpc<{ messages: unknown[] }>("awa", "koklo.listMessages", {
      projectId,
      conversationId,
    });
    expect(own.body.messages).toHaveLength(2);
  });

  it("lists 45 conversations 20 at a time, most recent first, then ends", async () => {
    await start();
    const projectId = await world();
    const [project] = await db.select().from(projects);
    const start0 = Date.parse("2026-03-01T10:00:00.000Z");
    await db.insert(coreAgentConversations).values(
      Array.from({ length: 45 }, (_, index) => ({
        organizationId: "lune",
        spaceId: (project as { spaceId: string }).spaceId,
        projectId,
        userId: "awa",
        title: `Conversation ${index + 1}`,
        updatedAt: new Date(start0 + index * 60_000),
      })),
    );
    // Léa's conversations are not in Awa's list.
    await db.insert(coreAgentConversations).values({
      organizationId: "lune",
      spaceId: (project as { spaceId: string }).spaceId,
      projectId,
      userId: "lea",
      title: "Léa's",
    });
    type Batch = { conversations: { title: string }[]; nextBefore: string | null };
    const one = (await rpc<Batch>("awa", "koklo.listConversations", { projectId })).body;
    expect(one.conversations).toHaveLength(20);
    expect(one.conversations[0]?.title).toBe("Conversation 45");
    expect(one.nextBefore).not.toBeNull();
    const two = (
      await rpc<Batch>("awa", "koklo.listConversations", { projectId, before: one.nextBefore })
    ).body;
    expect(two.conversations).toHaveLength(20);
    expect(two.conversations[0]?.title).toBe("Conversation 25");
    const three = (
      await rpc<Batch>("awa", "koklo.listConversations", { projectId, before: two.nextBefore })
    ).body;
    expect(three.conversations.map((entry) => entry.title)).toEqual([
      "Conversation 5",
      "Conversation 4",
      "Conversation 3",
      "Conversation 2",
      "Conversation 1",
    ]);
    expect(three.nextBefore).toBeNull();
    const titles = [...one.conversations, ...two.conversations, ...three.conversations].map(
      (entry) => entry.title,
    );
    expect(new Set(titles).size).toBe(45);
    // A cursor that is not one is refused, not guessed.
    const bad = await rpc("awa", "koklo.listConversations", { projectId, before: "nonsense" });
    expect(bad.status).toBe(400);
  });
});

describe("an AI key pasted in the conversation (ADR 0012, KO-206)", () => {
  it("is refused, stored removed, never reaches a model, and Koklo points to Settings", async () => {
    await start();
    const projectId = await world();
    const response = await chat(
      "awa",
      { projectId, message: `Use this key ${KEY} for the project` },
      "fr-FR",
    );
    expect(response.headers.get("x-koklo-refused")).toBe("1");
    const said = await streamedTextOf(response);
    expect(said).toContain("Réglages");
    expect(said).not.toContain(KEY);

    const rows = await db.select().from(coreAgentMessages).orderBy(coreAgentMessages.seq);
    expect(rows.map((row) => row.role)).toEqual(["user", "assistant"]);
    expect(rows[0]?.redacted).toBe(true);
    expect(JSON.stringify(rows)).not.toContain(KEY);
    expect(JSON.stringify(await db.select().from(coreAgentConversations))).not.toContain(KEY);
    // The same refusal on the operation that serves MCP.
    const asked = await rpc<{ refused: boolean; text: string }>(
      "awa",
      "koklo.ask",
      { projectId, message: KEY },
      "en",
    );
    expect(asked.body.refused).toBe(true);
    expect(asked.body.text).toContain("Settings");
    expect(JSON.stringify(await db.select().from(coreAgentMessages))).not.toContain(KEY);
    expect(modelRuns).toBe(0);
    // Nothing was written to the project either.
    expect(await db.select().from(coreActivity)).toEqual([]);
  });
});

describe("the organization's AI budget (KO-026, KO-206)", () => {
  it("refuses a turn with a translated message once the month's budget is spent, and stores nothing", async () => {
    await start(1_000);
    const projectId = await world();
    await db.insert(coreAiUsage).values({
      organizationId: "lune",
      month: new Date().toISOString().slice(0, 7),
      costMicroUsd: 1_000,
    });

    const response = await chat("awa", { projectId, message: "Hello" }, "fr-FR");
    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(((await response.json()) as { key: string }).key).toBe("kit.error.aiBudgetReached");
    const asked = await rpc("awa", "koklo.ask", { projectId, message: "Hello" });
    expect(asked.status).toBe(429);
    expect(asked.body.data?.key).toBe("kit.error.aiBudgetReached");
    expect(await db.select().from(coreAgentMessages)).toEqual([]);
    expect(await db.select().from(coreAgentConversations)).toEqual([]);
  });
});

describe("an irreversible operation Koklo wants to run (KO-005, KO-206)", () => {
  it("stops at a confirmation card in the thread, and nothing happens before the person decides", async () => {
    await start();
    const projectId = await world();
    const response = await chat("awa", {
      projectId,
      message: `call example_seal {"projectId":"${projectId}","name":"Pierre"}`,
    });
    expect(await streamedTextOf(response)).toBe("Waiting for your confirmation.");
    const conversationId = response.headers.get("x-koklo-conversation");
    const stored = await rpc<{
      messages: {
        parts: { type: string; output?: { status?: string; card?: { confirmationId: string } } }[];
      }[];
    }>("awa", "koklo.listMessages", { projectId, conversationId });
    const tool = stored.body.messages[1]?.parts.find((part) => part.type === "tool-example_seal");
    expect(tool?.output?.status).toBe("confirmation");
    const [request] = await db.select().from(coreAgentConfirmations);
    expect(request?.status).toBe("pending");
    expect(request?.operationId).toBe("example.seal");
    // Nothing was sealed.
    expect(
      await db.select().from(coreActivity).where(eq(coreActivity.operationId, "example.seal")),
    ).toEqual([]);
    // The card's button, as the person, approves it; her next identical call then runs once.
    const approved = await rpc("awa", "agents.approveConfirmation", {
      confirmationId: tool?.output?.card?.confirmationId,
    });
    expect(approved.status).toBe(200);
    // Reloaded, the card shows the person's decision, not "pending".
    const reloaded = await rpc<{
      messages: { parts: { type: string; output?: { card?: { status: string } } }[] }[];
    }>("awa", "koklo.listMessages", { projectId, conversationId });
    expect(
      reloaded.body.messages[1]?.parts.find((part) => part.type === "tool-example_seal")?.output
        ?.card?.status,
    ).toBe("approved");
    const again = await chat("awa", {
      projectId,
      conversationId,
      message: `call example_seal {"projectId":"${projectId}","name":"Pierre"}`,
    });
    expect(await streamedTextOf(again)).toBe("Done.");
    expect(
      await db.select().from(coreActivity).where(eq(coreActivity.operationId, "example.seal")),
    ).toHaveLength(1);
  });
});

describe("stopping an answer (KO-206)", () => {
  it("keeps what Koklo had written when the person stops it", async () => {
    await start();
    const projectId = await world();
    const stop = new AbortController();
    const response = await chat("awa", { projectId, message: "a slow one" }, "en", {
      signal: stop.signal,
    });
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    // Wait for Koklo to have written something before stopping it.
    let seen = "";
    while (!seen.includes("text-delta")) {
      const chunk = await reader.read();
      if (chunk.done) break;
      seen += new TextDecoder().decode(chunk.value);
    }
    stop.abort();
    await reader.cancel().catch(() => undefined);
    // The partial answer is stored once the loop notices.
    let rows = await db.select().from(coreAgentMessages);
    for (let attempt = 0; attempt < 50 && rows.length < 2; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 40));
      rows = await db.select().from(coreAgentMessages);
    }
    expect(rows.map((row) => row.role).sort()).toEqual(["assistant", "user"]);
    const answer = rows.find((row) => row.role === "assistant");
    expect(answer?.content.split(" ").length).toBeLessThan(200);
  });
});

describe("the door that does not stream (KO-206)", () => {
  it("answers whole through koklo.ask, in the person's own conversation", async () => {
    await start();
    const projectId = await world();
    const first = await rpc<{ conversationId: string; text: string }>("awa", "koklo.ask", {
      projectId,
      message: "Ping",
    });
    expect(first.body.text).toBe("Simulated Koklo: Ping");
    const next = await rpc<{ conversationId: string; text: string }>("awa", "koklo.ask", {
      projectId,
      conversationId: first.body.conversationId,
      message: "Pong",
    });
    expect(next.body.conversationId).toBe(first.body.conversationId);
    expect(next.body.text).toBe("Simulated Koklo: Pong");
    const read = await rpc<{ messages: unknown[] }>("awa", "koklo.listMessages", {
      projectId,
      conversationId: first.body.conversationId,
    });
    expect(read.body.messages).toHaveLength(4);
  });

  it("is not a tool of Koklo's own door: a model inside a model is refused", async () => {
    await start();
    const projectId = await world();
    const response = await chat("awa", {
      projectId,
      message: `call koklo_ask {"projectId":"${projectId}","message":"x"}`,
    });
    // The simulated model only calls tools it was given, and this one is not given: it answers as a message.
    expect(await streamedTextOf(response)).toContain("Simulated Koklo");
  });
});

describe("the budget counts every step, whatever happens to the turn (KO-026, KO-206)", () => {
  it("counts the steps that finished when the person stops the answer, and keeps the stored answer apart", async () => {
    const projectId = await world();
    await keyForLune();
    await start(undefined, {
      conversationModel: undefined,
      providerFor: (id) =>
        new ScriptedConversationProvider(
          id,
          stoppableConversationModel({ name: "idea_get", input: { projectId } }),
        ),
    });
    const stop = new AbortController();
    const response = await chat("awa", { projectId, message: "Look around" }, "en", {
      signal: stop.signal,
    });
    expect(response.status).toBe(200);
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    let seen = "";
    while (!seen.includes("Working")) {
      const chunk = await reader.read();
      if (chunk.done) break;
      seen += new TextDecoder().decode(chunk.value);
    }
    stop.abort();
    await reader.cancel().catch(() => undefined);
    let usage = await db.select().from(coreAiUsage);
    for (let attempt = 0; attempt < 50 && usage.length === 0; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 40));
      usage = await db.select().from(coreAiUsage);
    }
    // The first step finished (its tool call ran): it is counted, though the answer was cut.
    expect(usage[0]).toMatchObject({ calls: 1, ...STOPPABLE_STEP_TOKENS });
  });

  it("answers 429 when the budget runs out between opening the turn and streaming it", async () => {
    await start(1_000);
    // The month's budget is spent in the same commit that stores the person's message: after the opening's check,
    // before the stream's.
    await db.execute(sql`
      CREATE FUNCTION spend_on_message() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO core_ai_usage (organization_id, month, cost_micro_usd)
        VALUES (NEW.organization_id, to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM'), 1000)
        ON CONFLICT DO NOTHING;
        RETURN NEW;
      END $$`);
    await db.execute(sql`
      CREATE TRIGGER spend_on_message AFTER INSERT ON core_agent_messages
      FOR EACH ROW EXECUTE FUNCTION spend_on_message()`);
    const projectId = await world();
    const response = await chat("awa", { projectId, message: "Hello" });
    expect(response.status).toBe(429);
    expect(((await response.json()) as { key: string }).key).toBe("kit.error.aiBudgetReached");
  });
});

describe("trying a message again (KO-206)", () => {
  it("keeps the person's message once when the same one is sent again as a retry", async () => {
    await start();
    const projectId = await world();
    const first = await rpc<{ conversationId: string }>("awa", "koklo.openTurn", {
      projectId,
      message: "Hello",
    });
    const conversationId = first.body.conversationId;
    // The answer failed after the message was stored: the screen sends it again as a retry.
    const again = await chat("awa", { projectId, conversationId, message: "Hello", retry: true });
    expect(await streamedTextOf(again)).toBe("Simulated Koklo: Hello");
    const rows = await db.select().from(coreAgentMessages);
    expect(rows.map((row) => row.role).sort()).toEqual(["assistant", "user"]);
    // Without the flag, it is a new message.
    await (await chat("awa", { projectId, conversationId, message: "Hello" })).text();
    expect(
      (await db.select().from(coreAgentMessages)).filter((row) => row.role === "user"),
    ).toHaveLength(2);
  });
});

describe("what the streaming route accepts (KO-206)", () => {
  it("refuses a body that is not JSON", async () => {
    await start();
    const projectId = await world();
    const response = await app.request("/api/koklo/chat", {
      method: "POST",
      headers: { "x-test-user": "awa", "content-type": "text/plain" },
      body: JSON.stringify({ projectId, message: "Hello" }),
    });
    expect(response.status).toBe(415);
    expect(modelRuns).toBe(0);
  });

  it("lets a person stream two answers at once, and refuses a third until one ends", async () => {
    await start();
    const projectId = await world();
    const open = () => chat("awa", { projectId, message: "a slow one" });
    const [first, second] = [await open(), await open()];
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const third = await open();
    expect(third.status).toBe(429);
    expect(Number(third.headers.get("retry-after"))).toBeGreaterThan(0);
    await first.text();
    await second.text();
    expect((await open()).status).toBe(200);
  });
});

describe("an AI key hidden elsewhere than in the message (ADR 0012, KO-206)", () => {
  it("leaves a key in the page title or version out of the context, stored and sent", async () => {
    await start();
    const projectId = await world();
    const response = await chat("awa", {
      projectId,
      message: "Hello",
      context: { app: "idea", route: "/besoin", page: `Besoin ${KEY}`, version: KEY },
    });
    expect(response.status).toBe(200);
    await response.text();
    expect(JSON.stringify(await db.select().from(coreAgentConversations))).not.toContain(KEY);
    const [conversation] = await db.select().from(coreAgentConversations);
    expect(conversation?.context).toEqual({ app: "idea", route: "/besoin" });
  });

  it("stores and replays a tool's output that holds a key removed", async () => {
    await start();
    const projectId = await world();
    await writePage("awa", projectId, "besoin", `Notre clé ${KEY}`);
    const first = await chat("awa", {
      projectId,
      message: `call idea_get {"projectId":"${projectId}"}`,
    });
    await first.text();
    expect(JSON.stringify(await db.select().from(coreAgentMessages))).not.toContain(KEY);
    // The next turn replays the history: still no key.
    const conversationId = first.headers.get("x-koklo-conversation");
    const next = await chat("awa", { projectId, conversationId, message: "And now?" });
    expect(next.status).toBe(200);
    await next.text();
    expect(JSON.stringify(await db.select().from(coreAgentMessages))).not.toContain(KEY);
  });
});

describe("A conversation of several turns with a model that keeps its thinking (Claude 5)", () => {
  it("answers every next message, where the provider refuses a history that changed before a thinking block", async () => {
    await start(undefined, { conversationModel: thinkingConversationModel });
    const projectId = await world();
    const context = { app: "idea", route: "/besoin" };
    // The first turn calls a tool: thinking blocks sit in a tool loop, then in the stored answer.
    const first = await chat("awa", {
      projectId,
      message: `call idea_get {"projectId":"${projectId}"}`,
      context,
    });
    expect(await first.text()).not.toContain('"type":"error"');
    const conversationId = first.headers.get("x-koklo-conversation");
    for (const message of ["And now?", "One more"]) {
      const next = await chat("awa", { projectId, conversationId, message, context });
      expect(next.status).toBe(200);
      const raw = await next.text();
      expect(raw).not.toContain('"type":"error"');
      expect(await streamedTextOf(new Response(raw))).toBe(`Simulated Koklo: ${message}`);
    }
  });
});
