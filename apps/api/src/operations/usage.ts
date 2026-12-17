import { coreOperationSpecs, LLM_PROVIDERS, type LlmProvider } from "@koklo/contract";
import { coreAiUsage, llmCredentials } from "@koklo/db";
import { type AnyOperation, defineOperation } from "@koklo/kit";
import { and, asc, eq, isNull } from "drizzle-orm";
import { executorOf } from "./context.ts";

export interface UsageDeps {
  /** The instance's monthly AI ceiling per organization, in micro-dollars; undefined: none. */
  readonly capMicroUsd: number | undefined;
  readonly now?: () => Date;
}

const isProvider = (value: string): value is LlmProvider =>
  (LLM_PROVIDERS as readonly string[]).includes(value);

/**
 * What Koklo used this UTC month on the organization's key (KO-105, the "Koklo ce mois-ci" widget): the totals the
 * budget check already keeps in `core_ai_usage`, the ceiling the instance sets, and the provider of the key that works.
 * Nothing is attributed to projects yet, so the leading project and the planned tokens stay empty.
 */
export function usageOperations(deps: UsageDeps): readonly AnyOperation[] {
  const now = deps.now ?? (() => new Date());
  const monthlyUsage = defineOperation({
    ...coreOperationSpecs.agentMonthlyUsage,
    async run({ ctx }) {
      const db = executorOf(ctx);
      const month = now().toISOString().slice(0, 7);
      const [usage] = await db
        .select()
        .from(coreAiUsage)
        .where(
          and(eq(coreAiUsage.organizationId, ctx.organizationId), eq(coreAiUsage.month, month)),
        );
      const [key] = await db
        .select({ provider: llmCredentials.provider })
        .from(llmCredentials)
        .where(
          and(
            eq(llmCredentials.organizationId, ctx.organizationId),
            isNull(llmCredentials.invalidatedAt),
          ),
        )
        .orderBy(asc(llmCredentials.createdAt))
        .limit(1);
      const inputTokens = usage?.inputTokens ?? 0;
      const outputTokens = usage?.outputTokens ?? 0;
      return {
        month,
        tokens: inputTokens + outputTokens,
        inputTokens,
        outputTokens,
        calls: usage?.calls ?? 0,
        costMicroUsd: usage?.costMicroUsd ?? 0,
        capMicroUsd: deps.capMicroUsd ?? null,
        keyProvider: key && isProvider(key.provider) ? key.provider : null,
        plannedTokens: null,
        leadingProject: null,
      };
    },
  });
  return [monthlyUsage];
}
