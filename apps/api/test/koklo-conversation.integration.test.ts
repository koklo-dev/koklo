import { coreAgentConversations, coreAgentMessages, type Database, projects } from "@koklo/db";
import { llmCredential, trusted } from "@koklo/domain";
import { createTranslator, kitMessages, productSpace } from "@koklo/kit";
import { AiCapReachedError } from "@koklo/llm";
import { KOKLO_PROPOSAL_ANSWERS, SIMULATED_MODEL, SimulatedLlm } from "@koklo/llm/testing";
import { asc, eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConversationNotFoundError, runKokloTurn } from "../src/koklo-agent/conversation.ts";
import { defaultSpaceOf } from "../src/spaces.ts";
import { freshDatabase, seedMember } from "./helpers.ts";

/**
 * A turn of the conversation with Koklo (KO-204) against the simulated AI: no network, no key. Covers the refusal of a
 * pasted AI key (ADR 0012): the key is never stored, never reaches a model, and the person is sent to Settings.
 */

let db: Database;
let pool: pg.Pool;
let projectId: string;
const translator = createTranslator([kitMessages]);
const KEY = `sk-ant-${"api03-"}Zq9Xw8Vu7Ts6Rp5On4Ml3`;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "awa", name: "Awa" }, { id: "lune", role: "owner" });
  const space = await defaultSpaceOf(db, "lune", productSpace, "lea");
  const [project] = await db
    .insert(projects)
    .values({
      organizationId: "lune",
      spaceId: space.id,
      name: "salon",
      repoOwner: "lune",
      repoName: "salon",
    })
    .returning();
  projectId = (project as { id: string }).id;
});

afterAll(async () => {
  await pool?.end();
});

interface Meter {
  month: () => Promise<{
    calls: number;
    inputTokens: number;
    outputTokens: number;
    costMicroUsd: number;
  }>;
  record: (usage: unknown) => Promise<void>;
}
const freeMeter = (recorded: unknown[] = []): Meter => ({
  month: async () => ({ calls: 0, inputTokens: 0, outputTokens: 0, costMicroUsd: 0 }),
  record: async (usage) => {
    recorded.push(usage);
  },
});

function depsWith(
  provider = new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS),
  calls: { n: number } = { n: 0 },
  options: { meter?: Meter; capMicroUsd?: number; providerId?: string } = {},
) {
  const counting = {
    id: options.providerId ?? provider.id,
    complete: (request: Parameters<SimulatedLlm["complete"]>[0]) => {
      calls.n += 1;
      return provider.complete(request);
    },
    stream: provider.stream.bind(provider),
  };
  return {
    db,
    translator,
    provider: counting,
    model: SIMULATED_MODEL,
    credential: llmCredential("simulated-credential-01"),
    budget: { meter: options.meter ?? freeMeter(), capMicroUsd: options.capMicroUsd },
  } as never;
}

const turn = (message: string, extra: Record<string, unknown> = {}) => ({
  organizationId: "lune",
  projectId,
  userId: "lea",
  language: "en",
  message,
  moduleInstructions: trusted`You propose the pages of an idea.`,
  usage: "idea_space" as const,
  callBudget: {
    maxOutputTokens: 2000,
    timeoutMs: 30_000,
    maxPromptChars: 60_000,
    maxCostMicroUsd: 500_000,
  },
  correlationId: "turn-1",
  ...extra,
});

describe("conversation with Koklo (KO-204)", () => {
  it("answers with a proposal and keeps the exchange", async () => {
    const calls = { n: 0 };
    const { conversationId, reply } = await runKokloTurn(
      depsWith(undefined, calls),
      turn("Propose the pages"),
    );
    expect(calls.n).toBe(1);
    expect(reply.kind).toBe("proposal");
    const rows = await db
      .select()
      .from(coreAgentMessages)
      .where(eq(coreAgentMessages.conversationId, conversationId));
    expect(rows.map((r) => r.role)).toEqual(["user", "assistant"]);
    const [conversation] = await db
      .select()
      .from(coreAgentConversations)
      .where(eq(coreAgentConversations.id, conversationId));
    expect(conversation?.spaceId).toBeTruthy();
    expect(rows.every((r) => r.organizationId === "lune")).toBe(true);
  });

  it("keeps the person's message before Koklo's, in order, over several turns", async () => {
    const first = await runKokloTurn(depsWith(), turn("One"));
    await runKokloTurn(depsWith(), turn("Two", { conversationId: first.conversationId }));
    const rows = await db
      .select()
      .from(coreAgentMessages)
      .where(eq(coreAgentMessages.conversationId, first.conversationId))
      .orderBy(asc(coreAgentMessages.seq));
    expect(rows.map((r) => r.role)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(rows.map((r) => r.content).filter((_, i) => i % 2 === 0)).toEqual(["One", "Two"]);
  });

  it("records the AI usage of the organization after the call", async () => {
    const recorded: unknown[] = [];
    await runKokloTurn(
      depsWith(undefined, undefined, { meter: freeMeter(recorded), providerId: "anthropic" }),
      turn("Propose the pages"),
    );
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ organizationId: "lune", provider: "anthropic" });
  });

  it("stops over budget before any model call, and keeps what the person said", async () => {
    const calls = { n: 0 };
    const meter: Meter = {
      ...freeMeter(),
      month: async () => ({ calls: 9, inputTokens: 9, outputTokens: 9, costMicroUsd: 1_000_000 }),
    };
    await expect(
      runKokloTurn(depsWith(undefined, calls, { meter, capMicroUsd: 1000 }), turn("Propose")),
    ).rejects.toBeInstanceOf(AiCapReachedError);
    expect(calls.n).toBe(0);
    const rows = await db.select().from(coreAgentMessages);
    expect(rows.map((r) => [r.role, r.content])).toEqual([["user", "Propose"]]);
  });

  it("leaves no conversation behind when storing fails", async () => {
    await expect(
      runKokloTurn(
        depsWith(),
        turn("Hello", { projectId: "00000000-0000-4000-8000-000000000000" }),
      ),
    ).rejects.toBeInstanceOf(ConversationNotFoundError);
    expect(await db.select().from(coreAgentConversations)).toHaveLength(0);
  });

  it("refuses a pasted AI key: no model call, nothing stored, told to use Settings", async () => {
    const calls = { n: 0 };
    const { conversationId, reply } = await runKokloTurn(
      depsWith(undefined, calls),
      turn(`Here is my key ${KEY}, run the proposal with it`),
    );
    expect(calls.n).toBe(0);
    expect(reply.kind).toBe("refused");
    expect(reply.kind).toBe("refused");
    expect(reply.kind === "refused" && reply.text).toContain("Settings");
    const rows = await db
      .select()
      .from(coreAgentMessages)
      .where(eq(coreAgentMessages.conversationId, conversationId));
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.role === "user")?.redacted).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("Zq9Xw8Vu7Ts6");
  });

  it("tells the person in their own language", async () => {
    const { reply } = await runKokloTurn(depsWith(), turn(`clé ${KEY}`, { language: "fr" }));
    expect(reply.kind).toBe("refused");
    expect(reply.kind === "refused" && reply.text).toContain("Réglages");
  });

  it("leaves out a source that holds a key, tells so, and keeps the person's message", async () => {
    const calls = { n: 0 };
    const { conversationId, reply } = await runKokloTurn(
      depsWith(undefined, calls),
      turn("Propose the pages", { sources: [`notes ${KEY}`], language: "en" }),
    );
    expect(calls.n).toBe(1);
    expect(reply.kind).toBe("proposal");
    expect(reply.kind === "proposal" && reply.notices).toHaveLength(1);
    const rows = await db
      .select()
      .from(coreAgentMessages)
      .where(eq(coreAgentMessages.conversationId, conversationId))
      .orderBy(asc(coreAgentMessages.seq));
    expect(rows[0]).toMatchObject({ content: "Propose the pages", redacted: false });
  });

  it("keeps a conversation to its person and project", async () => {
    const { conversationId } = await runKokloTurn(depsWith(), turn("Propose the pages"));
    await expect(
      runKokloTurn(depsWith(), turn("Hello", { userId: "awa", conversationId })),
    ).rejects.toBeInstanceOf(ConversationNotFoundError);
  });
});
