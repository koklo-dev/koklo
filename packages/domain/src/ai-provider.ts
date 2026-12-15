import type { AiUsage } from "./ai-usage.ts";
import type { LlmBudget } from "./llm-budget.ts";
import type { LlmCredential } from "./llm-credential.ts";
import type { FramedPrompt } from "./llm-prompt.ts";
import type { LlmStreamEvent } from "./llm-provider.ts";
import type { LlmProviderId } from "./llm-provider-id.ts";
import type { LlmOutputSpec, LlmResponse, LlmTrace } from "./llm-request.ts";

/** An AI call of the product: a use, never a provider or a model (the engine resolves them). */
export interface AiRequest {
  readonly organizationId: string;
  /** User behind the call, if known: they sign the engine's audit rows (never a content). */
  readonly userId?: string;
  readonly usage: AiUsage;
  /** Data to be processed in the EU: drops ineligible providers (A5, per call). */
  readonly euOnly: boolean;
  readonly prompt: FramedPrompt;
  readonly output: LlmOutputSpec;
  readonly budget: LlmBudget;
  readonly temperature?: number;
  readonly signal?: AbortSignal;
  readonly trace: LlmTrace;
}

/** Response: `provider` and `model` are the ones actually served (backup included). */
export type AiResponse = LlmResponse & { readonly provider: LlmProviderId };

export interface AiProvider {
  /**
   * Preliminary check, without a call to the model or counting: cap reached or no usable provider
   * (the engine then throws its errors). Lets the caller refuse before writing its audit or its quota.
   */
  preflight(request: AiRequest): Promise<void>;
  complete(request: AiRequest): Promise<AiResponse>;
  stream(request: AiRequest): AsyncIterable<LlmStreamEvent>;
}

export interface AiUsageModel {
  readonly provider: LlmProviderId;
  readonly model: string;
}

/** Settings of an organization read by the engine. */
export interface AiRouting {
  readonly primary?: LlmProviderId;
  readonly fallback?: LlmProviderId;
  readonly fallbackEnabled: boolean;
  readonly usageModels: Readonly<Partial<Record<AiUsage, AiUsageModel>>>;
  /** Providers for which a valid key exists (not removed, not invalidated). */
  readonly availableProviders: readonly LlmProviderId[];
  /** Monthly cap in micro-dollars; absent = no cap (A1). */
  readonly monthlyCapMicroUsd?: number;
}

export interface AiRoutingStore {
  load(organizationId: string): Promise<AiRouting>;
}

export interface ResolvedCredential {
  readonly credential: LlmCredential;
  readonly baseUrl?: string;
  readonly defaultModel?: string;
  /** Revision of the stored key (opaque): compare-and-swap of a key's rejection. */
  readonly revision?: string;
}

/** The only door to a key: injected only into the engine and the key service. */
export interface AiCredentialSource {
  resolve(organizationId: string, provider: LlmProviderId): Promise<ResolvedCredential | undefined>;
}

export interface AiMonthConsumption {
  readonly costMicroUsd: number;
  readonly warnedThisMonth: boolean;
}

export interface AiUsageMeter {
  /** Consumption of the current UTC month, all providers together. */
  month(organizationId: string): Promise<AiMonthConsumption>;
  /** Sets the month's alert marker; true for the only caller that set it (atomic). */
  markCapWarned(organizationId: string): Promise<boolean>;
  record(entry: {
    readonly organizationId: string;
    readonly provider: LlmProviderId;
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly costMicroUsd: number;
  }): Promise<void>;
}

/**
 * Life of the keys, reported by the engine (the only one that knows which provider actually served). Best
 * effort: a failure is ignored by the engine. `rejected` is only called on an explicit 401.
 */
export interface AiKeyHooks {
  used(event: { readonly organizationId: string; readonly provider: LlmProviderId }): Promise<void>;
  rejected(event: {
    readonly organizationId: string;
    readonly provider: LlmProviderId;
    readonly revision?: string;
    readonly userId?: string;
  }): Promise<void>;
}

export interface QualifiedModel {
  readonly provider: LlmProviderId;
  readonly model: string;
  readonly usages: readonly AiUsage[];
  /** Economical model (label on the screen, TK-98). */
  readonly economy: boolean;
}

export interface QualifiedModelCatalog {
  list(): readonly QualifiedModel[];
}

/** (Closed) reasons of a fallback: never free text or content. */
export type AiFallbackReason = "auth" | "rate_limited" | "quota" | "unavailable" | "timeout";

/** Events of the engine meant for the audit log: without content, key or model. */
export type AiEvent =
  | {
      readonly type: "llm.fallback";
      readonly organizationId: string;
      readonly usage: AiUsage;
      readonly from: LlmProviderId;
      readonly to: LlmProviderId;
      readonly reason: AiFallbackReason;
      readonly userId?: string;
    }
  | { readonly type: "ai.cap_warning"; readonly organizationId: string; readonly userId?: string };

export interface AiEventSink {
  emit(event: AiEvent): void | Promise<void>;
}
