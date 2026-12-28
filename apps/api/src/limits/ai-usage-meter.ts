import { type Database, pgAiUsageMeter } from "@koklo/db";
import type { MonthlyBudget } from "@koklo/llm";

export { pgAiUsageMeter };

/** The monthly AI budget of the instance's organizations: `KOKLO_AI_MONTHLY_BUDGET_USD`, fed by recorded usage. */
export function aiBudgetOf(db: Database, capMicroUsd: number | undefined): MonthlyBudget {
  return { meter: pgAiUsageMeter(db), capMicroUsd };
}
