import { randomUUID } from "node:crypto";
import { type Database, llmCredentials } from "@koklo/db";
import {
  type AiEventSink,
  type AiRouting,
  type AiRoutingStore,
  type AiUsage,
  isLlmProviderId,
  type LlmProvider,
  type LlmProviderId,
  type LlmResponse,
  llmCredential,
} from "@koklo/domain";
import type { TokenCipher } from "@koklo/github";
import { Invalid, type KitAgent, type KitProposalOutcome } from "@koklo/kit";
import {
  AiNotConfiguredError,
  AiProviderRouter,
  budgetedProvider,
  type CredentialLookup,
  cappedRouting,
  createSdkProvider,
  LlmCredentialResolver,
  launchCatalog,
  type MonthlyBudget,
  PROPOSAL_BUDGETS,
  type ProposalCall,
  ResolverCredentialSource,
  runProposal,
} from "@koklo/llm";
import { and, eq } from "drizzle-orm";
import { logger } from "../logger.ts";

/** Who asks, as the operation's call scope knows it. */
export interface ProposalScope {
  readonly organizationId: string;
  readonly userId: string | null;
}

export interface ProposalAgentOptions {
  readonly db: Database;
  /** Encryption of the organizations' AI keys; `null` without `KOKLO_ENCRYPTION_KEY`. */
  readonly cipher: TokenCipher | null;
  /** The monthly AI budget of the instance (KO-026), checked before each call and fed after it. */
  readonly budget: MonthlyBudget;
  /** The simulated AI of `KOKLO_LLM=fake` (development and tests): no key, no network, same budget. */
  readonly llm?: LlmProvider | undefined;
  /** Test only: replaces the provider adapters the router builds (a fake transport instead of the network). */
  readonly providerFor?: ((id: LlmProviderId) => LlmProvider) | undefined;
}

/** The AI use a module's proposal counts as: it picks the qualified model of the routing (KO-104). */
const USAGE_OF_MODULE: Readonly<Record<string, AiUsage>> = { idea: "idea_space" };
const DEFAULT_USAGE: AiUsage = "spec_deliverables";

/** What one proposal run may spend: the same ceilings as a batch of proposals (the call, not the month). */
const CALL_BUDGET = PROPOSAL_BUDGETS["proposal-batch"];

/** The keys of an organization, as the router's credential source reads them. */
export function pgCredentialLookup(db: Database): CredentialLookup {
  return {
    async find(organizationId, provider) {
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

export const logEvents: AiEventSink = {
  emit: (event) => {
    logger.info({ event: event.type, organizationId: event.organizationId }, "ai engine event");
  },
};

/**
 * The model call of a proposal run, for one organization. With the simulated AI, the provider is called directly within
 * the monthly budget. Otherwise it goes through the router (KO-104): the organization's own key, the provider and model
 * its routing picks, the monthly cap checked before the call (`AiCapReachedError`, answered `429` by the
 * `aiBudgetRefusals` middleware) and the usage recorded after it. An organization with no usable key gets
 * `kit.error.agentUnavailable`.
 */
function completerOf(options: ProposalAgentOptions, scope: ProposalScope, usage: AiUsage) {
  const { db, cipher, budget, llm } = options;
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
    routing: cappedRouting(routingStoreOf(db), budget.capMicroUsd),
    credentials: new ResolverCredentialSource(
      new LlmCredentialResolver(pgCredentialLookup(db), cipher),
    ),
    meter: budget.meter,
    catalog: launchCatalog(),
    events: logEvents,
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

/**
 * Koklo's agent for one call of `<module>.propose` (KO-208): the platform side of `defineProposal`. It runs the agent
 * core's `runProposal` (shared frame, the module's `Trusted` instructions, untrusted data, the refusal of a pasted AI
 * key of ADR 0012, the proportion rule) with the organization's credential and within its monthly AI budget. Nothing is
 * written: the outcome is a proposal, and a person's accept calls the module's own operation.
 */
export function proposalAgentOf(options: ProposalAgentOptions, scope: ProposalScope): KitAgent {
  return {
    async propose(request): Promise<KitProposalOutcome> {
      const usage = USAGE_OF_MODULE[request.module] ?? DEFAULT_USAGE;
      let result: Awaited<ReturnType<typeof runProposal>>;
      try {
        result = await runProposal(completerOf(options, scope, usage), {
          moduleInstructions: request.instructions,
          usage,
          request: request.request,
          depth: request.depth,
          sources: request.sources ?? [],
          alreadyProposed: request.alreadyProposed ?? [],
          budget: CALL_BUDGET,
          correlationId: randomUUID(),
        });
      } catch (error) {
        if (error instanceof AiNotConfiguredError) {
          throw new Invalid({
            key: "kit.error.agentUnavailable",
            message: "No AI key is usable for this organization.",
            cause: error,
          });
        }
        throw error;
      }
      if (result.status === "refused") {
        return { status: "refused", messageKey: result.messageKey };
      }
      return {
        status: "proposal",
        depth: result.depth,
        items: result.output.items,
        questions: result.output.questions,
        leftOut: result.output.leftOut,
        notices: result.notices,
      };
    },
  };
}
