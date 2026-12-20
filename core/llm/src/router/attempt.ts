import type {
  AiCredentialSource,
  AiEventSink,
  AiKeyHooks,
  AiRequest,
  AiRouting,
  AiRoutingStore,
  AiUsageMeter,
  LlmProvider,
  LlmProviderId,
  LlmRequest,
  QualifiedModelCatalog,
} from "@koklo/domain";
import type { PlanInput } from "./plan.ts";

export interface AiProviderRouterDeps {
  readonly routing: AiRoutingStore;
  readonly credentials: AiCredentialSource;
  readonly meter: AiUsageMeter;
  readonly catalog: QualifiedModelCatalog;
  readonly events: AiEventSink;
  /** Life of the keys (last use, rejection); optional. */
  readonly keys?: AiKeyHooks;
  /** Factory of a provider's adapter (the engine knows no SDK). */
  readonly providerFor: (id: LlmProviderId) => LlmProvider;
}

/** Resolved target: provider, model, and the parts of the key needed for the call. */
export interface Attempt {
  readonly provider: LlmProviderId;
  readonly model: string;
  readonly credential: LlmRequest["credential"];
  readonly baseUrl?: string;
  readonly revision?: string;
}

export interface Prepared {
  readonly plan: PlanInput;
  readonly routing: AiRouting;
  readonly main: Attempt;
}

/** What a conversation needs of the router: who asks and for what, since it builds its own model (KO-206). */
export type AiConversationRequest = Pick<AiRequest, "organizationId" | "usage" | "euOnly"> &
  Partial<Pick<AiRequest, "userId">>;

/** The provider, model and key the organization's routing picked for a conversation, and how to count its spending. */
export interface AiConversationTarget {
  readonly provider: LlmProviderId;
  readonly model: string;
  readonly credential: LlmRequest["credential"];
  readonly baseUrl?: string;
  /** Records the tokens a finished turn spent (monthly budget, warning at 80%, last use of the key). */
  count(usage: { readonly inputTokens: number; readonly outputTokens: number }): Promise<void>;
}

/** The user of the call, only if known (never an undefined property). */
export const userOf = (request: AiRequest): { userId?: string } =>
  request.userId === undefined ? {} : { userId: request.userId };

/** Absent fields are not passed on (never an undefined property). */
export const llmRequestOf = (request: AiRequest, attempt: Attempt): LlmRequest => ({
  model: attempt.model,
  credential: attempt.credential,
  prompt: request.prompt,
  output: request.output,
  budget: request.budget,
  trace: request.trace,
  ...(attempt.baseUrl === undefined ? {} : { baseUrl: attempt.baseUrl }),
  ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
  ...(request.signal === undefined ? {} : { signal: request.signal }),
});
