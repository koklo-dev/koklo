import {
  type AiRoutingStore,
  type AiUsageMeter,
  isLlmProviderId,
  type LlmProvider,
  type LlmRequest,
  type LlmStreamEvent,
  type LlmUsage,
} from "@koklo/domain";
import { actualCostMicroUsd } from "../common/pricing.ts";
import { capStateOf } from "./cap.ts";
import { AiCapReachedError } from "./errors.ts";

/** An organization's monthly AI budget (KO-026): what it spent this UTC month, and the ceiling, if any. */
export interface MonthlyBudget {
  readonly meter: AiUsageMeter;
  /** Micro-dollars per organization and UTC month; undefined: no ceiling, usage is still recorded. */
  readonly capMicroUsd: number | undefined;
}

/** Refuses before any provider call once the organization's spending this month reached the ceiling. */
export async function assertWithinBudget(
  budget: MonthlyBudget,
  organizationId: string,
): Promise<void> {
  if (budget.capMicroUsd === undefined) return;
  const consumption = await budget.meter.month(organizationId);
  if (capStateOf(consumption, budget.capMicroUsd) === "suspended") throw new AiCapReachedError();
}

async function recordUsage(
  budget: MonthlyBudget,
  organizationId: string,
  provider: LlmProvider,
  model: string,
  usage: LlmUsage,
): Promise<void> {
  // The test provider has no price: nothing to spend.
  if (!isLlmProviderId(provider.id)) return;
  await budget.meter.record({
    organizationId,
    provider: provider.id,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    costMicroUsd: actualCostMicroUsd(provider.id, model, usage),
  });
}

async function* budgetedStream(
  provider: LlmProvider,
  request: LlmRequest,
  organizationId: string,
  budget: MonthlyBudget,
): AsyncGenerator<LlmStreamEvent> {
  await assertWithinBudget(budget, organizationId);
  for await (const event of provider.stream(request)) {
    if (event.type === "end") {
      await recordUsage(budget, organizationId, provider, event.model, event.usage);
    }
    yield event;
  }
}

/**
 * A provider that serves one organization within its monthly budget: the ceiling is checked before each call, and
 * each call's tokens and metered cost are recorded, which feeds the next check. For callers that reach a provider
 * directly; `AiProviderRouter` does the same with `cappedRouting`.
 */
export function budgetedProvider(
  provider: LlmProvider,
  organizationId: string,
  budget: MonthlyBudget,
): LlmProvider {
  return {
    id: provider.id,
    complete: async (request) => {
      await assertWithinBudget(budget, organizationId);
      const response = await provider.complete(request);
      await recordUsage(budget, organizationId, provider, response.model, response.usage);
      return response;
    },
    stream: (request) => budgetedStream(provider, request, organizationId, budget),
  };
}

/** The organization's routing under the instance's monthly ceiling: the lower of the two applies. */
export function cappedRouting(
  store: AiRoutingStore,
  capMicroUsd: number | undefined,
): AiRoutingStore {
  if (capMicroUsd === undefined) return store;
  return {
    load: async (organizationId) => {
      const routing = await store.load(organizationId);
      const own = routing.monthlyCapMicroUsd;
      return {
        ...routing,
        monthlyCapMicroUsd: own === undefined ? capMicroUsd : Math.min(own, capMicroUsd),
      };
    },
  };
}
