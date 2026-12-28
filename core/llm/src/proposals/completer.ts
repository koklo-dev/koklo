import {
  type AiEventSink,
  type AiRoutingStore,
  type AiUsage,
  type LlmProvider,
  type LlmProviderId,
  type LlmResponse,
  llmCredential,
} from "@koklo/domain";
import type { ProposalCall, ProposalCompleter } from "../agent/run-proposal.ts";
import { ResolverCredentialSource } from "../credentials/credential-source.ts";
import {
  type CredentialCipher,
  type CredentialLookup,
  LlmCredentialResolver,
} from "../credentials/resolver.ts";
import { launchCatalog } from "../qualification/launch-catalog.ts";
import { AiProviderRouter } from "../router/engine.ts";
import { budgetedProvider, cappedRouting, type MonthlyBudget } from "../router/monthly-budget.ts";
import { createSdkProvider } from "../sdk/sdk-provider.ts";

export interface CompleterOptions {
  /** The simulated AI of `KOKLO_LLM=fake` (development and tests): no key, no network, same budget. */
  readonly llm?: LlmProvider | undefined;
  /** The monthly AI budget of the instance (KO-026), checked before each call and fed after it. */
  readonly budget: MonthlyBudget;
  /** Which providers the organization has a key for. */
  readonly routing: AiRoutingStore;
  /** The organization's stored keys, and their decryption (`null` without `KOKLO_ENCRYPTION_KEY`). */
  readonly credentials: CredentialLookup;
  readonly cipher: CredentialCipher | null;
  readonly events: AiEventSink;
  /** Test only: replaces the provider adapters the router builds (a fake transport instead of the network). */
  readonly providerFor?: ((id: LlmProviderId) => LlmProvider) | undefined;
}

/**
 * The model call of an agent run, for one organization (the API's proposals and the worker's runs). With the
 * simulated AI, the provider is called directly within the monthly budget. Otherwise it goes through the router
 * (KO-104): the organization's own key, the provider and model its routing picks, the monthly cap checked before the
 * call (`AiCapReachedError`) and the usage recorded after it.
 */
export function completerFor(
  options: CompleterOptions,
  scope: { readonly organizationId: string; readonly userId: string | null },
  usage: AiUsage,
): ProposalCompleter {
  const { budget, llm } = options;
  if (llm) {
    const provider = budgetedProvider(llm, scope.organizationId, budget);
    return (call: ProposalCall): Promise<LlmResponse> =>
      provider.complete({
        model: "koklo-simulated",
        credential: llmCredential("simulated-key-0000000000"),
        prompt: call.prompt,
        output: call.output,
        budget: call.budget,
        trace: call.trace,
      });
  }
  const router = new AiProviderRouter({
    routing: cappedRouting(options.routing, budget.capMicroUsd),
    credentials: new ResolverCredentialSource(
      new LlmCredentialResolver(options.credentials, options.cipher),
    ),
    meter: budget.meter,
    catalog: launchCatalog(),
    events: options.events,
    providerFor: options.providerFor ?? ((id) => createSdkProvider(id)),
  });
  return (call: ProposalCall): Promise<LlmResponse> =>
    router.complete({
      organizationId: scope.organizationId,
      ...(scope.userId ? { userId: scope.userId } : {}),
      usage,
      euOnly: false,
      prompt: call.prompt,
      output: call.output,
      budget: call.budget,
      trace: call.trace,
    });
}
