import {
  type AiRouting,
  type AiRoutingStore,
  type AiUsageMeter,
  isLlmProviderId,
  type LlmProviderId,
} from "@koklo/domain";
import { and, eq, isNull, sql } from "drizzle-orm";
import { llmCredentials } from "./auth-schema.ts";
import type { Database } from "./client.ts";
import { coreAiUsage } from "./limits-schema.ts";

/**
 * The AI ports the API and the worker read from the database: the organization's keys, which providers it has a key
 * for, and what it spent this month. The router and the credential resolver of `@koklo/llm` take these shapes.
 */

const monthOf = (date: Date): string => date.toISOString().slice(0, 7);

/**
 * The AI spending of each organization per UTC month, in `core_ai_usage` (KO-026): every recorded call adds its tokens
 * and metered cost, and the monthly budget is read from the same row.
 */
export function pgAiUsageMeter(db: Database, now: () => Date = () => new Date()): AiUsageMeter {
  return {
    async month(organizationId) {
      const [row] = await db
        .select({ cost: coreAiUsage.costMicroUsd, warnedAt: coreAiUsage.capWarnedAt })
        .from(coreAiUsage)
        .where(
          and(
            eq(coreAiUsage.organizationId, organizationId),
            eq(coreAiUsage.month, monthOf(now())),
          ),
        );
      return { costMicroUsd: row?.cost ?? 0, warnedThisMonth: Boolean(row?.warnedAt) };
    },
    async markCapWarned(organizationId) {
      const month = monthOf(now());
      await db.insert(coreAiUsage).values({ organizationId, month }).onConflictDoNothing();
      const marked = await db
        .update(coreAiUsage)
        .set({ capWarnedAt: sql`now()` })
        .where(
          and(
            eq(coreAiUsage.organizationId, organizationId),
            eq(coreAiUsage.month, month),
            isNull(coreAiUsage.capWarnedAt),
          ),
        )
        .returning({ month: coreAiUsage.month });
      return marked.length === 1;
    },
    async record({ organizationId, inputTokens, outputTokens, costMicroUsd }) {
      await db
        .insert(coreAiUsage)
        .values({
          organizationId,
          month: monthOf(now()),
          calls: 1,
          inputTokens,
          outputTokens,
          costMicroUsd,
        })
        .onConflictDoUpdate({
          target: [coreAiUsage.organizationId, coreAiUsage.month],
          set: {
            calls: sql`${coreAiUsage.calls} + 1`,
            inputTokens: sql`${coreAiUsage.inputTokens} + ${inputTokens}`,
            outputTokens: sql`${coreAiUsage.outputTokens} + ${outputTokens}`,
            costMicroUsd: sql`${coreAiUsage.costMicroUsd} + ${costMicroUsd}`,
          },
        });
    },
  };
}

/** The keys of an organization, as the credential resolver reads them. */
export function pgCredentialLookup(db: Database) {
  return {
    async find(organizationId: string, provider: LlmProviderId) {
      const [found] = await db
        .select()
        .from(llmCredentials)
        .where(
          and(
            eq(llmCredentials.organizationId, organizationId),
            eq(llmCredentials.provider, provider),
          ),
        );
      if (!found) return null;
      return {
        id: found.id,
        secret: { ciphertext: found.ciphertext, nonce: found.nonce, keyVersion: found.keyVersion },
        defaultModel: found.defaultModel,
        baseUrl: found.baseUrl,
        invalidatedAt: found.invalidatedAt?.toISOString() ?? null,
        revision: Buffer.from(found.nonce).toString("hex"),
      };
    },
  };
}

/** Which providers have a valid key for the organization; the primary and the fallback come with the settings screen. */
export function routingStoreOf(db: Database): AiRoutingStore {
  return {
    async load(organizationId): Promise<AiRouting> {
      const rows = await db
        .select({ provider: llmCredentials.provider, invalidatedAt: llmCredentials.invalidatedAt })
        .from(llmCredentials)
        .where(eq(llmCredentials.organizationId, organizationId));
      return {
        fallbackEnabled: false,
        usageModels: {},
        availableProviders: rows
          .filter((row) => row.invalidatedAt === null)
          .map((row) => row.provider)
          .filter(isLlmProviderId),
      };
    },
  };
}
