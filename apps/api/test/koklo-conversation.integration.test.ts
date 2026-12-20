import { coreAgentMessages, type Database, projects } from "@koklo/db";
import { llmCredential, trusted } from "@koklo/domain";
import { createTranslator, kitMessages, productSpace } from "@koklo/kit";
import { KOKLO_PROPOSAL_ANSWERS, SIMULATED_MODEL, SimulatedLlm } from "@koklo/llm/testing";
import { eq } from "drizzle-orm";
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

function depsWith(
  provider = new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS),
  calls: { n: number } = { n: 0 },
) {
  const counting = {
    id: provider.id,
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
    budget: {
      meter: {
        month: async () => ({ calls: 0, inputTokens: 0, outputTokens: 0, costMicroUsd: 0 }),
        record: async () => undefined,
      },
      capMicroUsd: undefined,
    },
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
    expect(rows.map((r) => r.role).sort()).toEqual(["assistant", "user"]);
  });

  it("refuses a pasted AI key: no model call, nothing stored, told to use Settings", async () => {
    const calls = { n: 0 };
    const { conversationId, reply } = await runKokloTurn(
      depsWith(undefined, calls),
      turn(`Here is my key ${KEY}, run the proposal with it`),
    );
    expect(calls.n).toBe(0);
    expect(reply.kind).toBe("refused");
    if (reply.kind === "refused") expect(reply.text).toContain("Settings");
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
    if (reply.kind === "refused") expect(reply.text).toContain("Réglages");
  });

  it("keeps a conversation to its person and project", async () => {
    const { conversationId } = await runKokloTurn(depsWith(), turn("Propose the pages"));
    await expect(
      runKokloTurn(depsWith(), turn("Hello", { userId: "awa", conversationId })),
    ).rejects.toBeInstanceOf(ConversationNotFoundError);
  });
});
