import {
  type AiRouting,
  type AiUsage,
  type LlmProviderId,
  llmProviderTraits,
  type QualifiedModelCatalog,
} from "@koklo/domain";
import { ANTHROPIC_DEFAULT_MODEL } from "../anthropic/constants.ts";
import type { AiNotConfiguredReason } from "./errors.ts";

/**
 * A provider to try. `model` comes from the use row or the qualified catalog (backup);
 * `fallbackModel` serves when the key has no default model.
 */
export interface Target {
  readonly provider: LlmProviderId;
  readonly model?: string;
  readonly fallbackModel?: string;
}

export interface PlanInput {
  readonly routing: AiRouting;
  readonly catalog: QualifiedModelCatalog;
  readonly usage: AiUsage;
  readonly euOnly: boolean;
}

/** A key exists, and the provider is allowed when the data must stay in the EU (A5). */
const eligible = ({ routing, euOnly }: PlanInput, provider: LlmProviderId): boolean =>
  routing.availableProviders.includes(provider) &&
  (!euOnly || llmProviderTraits(provider).euEligible);

/** Qualified model of the catalog for this provider and this use. */
export const qualifiedModel = (
  catalog: QualifiedModelCatalog,
  provider: LlmProviderId,
  usage: AiUsage,
): string | undefined =>
  catalog.list().find((entry) => entry.provider === provider && entry.usages.includes(usage))
    ?.model;

/** Default model of a provider: the catalog's qualified one, otherwise Sonnet at Anthropic (A4). */
const defaultModelOf = (input: PlanInput, provider: LlmProviderId): string | undefined =>
  qualifiedModel(input.catalog, provider, input.usage) ??
  (provider === "anthropic" ? ANTHROPIC_DEFAULT_MODEL : undefined);

const withDefault = (input: PlanInput, provider: LlmProviderId, model?: string): Target => {
  const fallbackModel = defaultModelOf(input, provider);
  return {
    provider,
    ...(model === undefined ? {} : { model }),
    ...(fallbackModel === undefined ? {} : { fallbackModel }),
  };
};

/** Order: use row, primary, Anthropic (A4), the only key when there is no primary. */
export const mainTargets = (input: PlanInput): Target[] => {
  const { routing, usage } = input;
  const row = routing.usageModels[usage];
  const available = routing.availableProviders.filter((provider) => eligible(input, provider));
  const ordered: Target[] = [];
  if (row !== undefined && eligible(input, row.provider)) {
    ordered.push(withDefault(input, row.provider, row.model));
  }
  if (routing.primary !== undefined && eligible(input, routing.primary)) {
    ordered.push(withDefault(input, routing.primary));
  }
  if (eligible(input, "anthropic")) {
    ordered.push(withDefault(input, "anthropic"));
  }
  if (routing.primary === undefined && available.length === 1) {
    ordered.push(withDefault(input, available[0] as LlmProviderId));
  }
  return ordered.filter((t, i) => ordered.findIndex((o) => o.provider === t.provider) === i);
};

/** Backup: a single one, enabled, eligible, different from the served one, and with a model qualified for the use. */
export const fallbackTarget = (input: PlanInput, served: LlmProviderId): Target | undefined => {
  const { routing, catalog, usage } = input;
  const provider = routing.fallback;
  if (!routing.fallbackEnabled || provider === undefined || provider === served) {
    return undefined;
  }
  const model = eligible(input, provider) ? qualifiedModel(catalog, provider, usage) : undefined;
  return model === undefined ? undefined : { provider, model };
};

/** Reason why there is no target: EU exclusion only when it is the cause. */
export const notConfiguredReason = (input: PlanInput): AiNotConfiguredReason =>
  input.euOnly &&
  input.routing.availableProviders.some((provider) => !llmProviderTraits(provider).euEligible) &&
  !input.routing.availableProviders.some((provider) => eligible(input, provider))
    ? "eu-restricted"
    : "no-credential";
