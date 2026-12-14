import { coreAiUsage, type Database } from "@koklo/db";
import type { AiUsageMeter } from "@koklo/domain";
import type { MonthlyBudget } from "@koklo/llm";
import { and, eq, isNull, sql } from "drizzle-orm";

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

/** The monthly AI budget of the instance's organizations: `KOKLO_AI_MONTHLY_BUDGET_USD`, fed by recorded usage. */
export function aiBudgetOf(db: Database, capMicroUsd: number | undefined): MonthlyBudget {
  return { meter: pgAiUsageMeter(db), capMicroUsd };
}
