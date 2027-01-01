import { randomUUID } from "node:crypto";
import { type Database, pgCredentialLookup, routingStoreOf } from "@koklo/db";
import {
  type AiEventSink,
  type AiUsage,
  LlmAuthError,
  LlmBudgetExceededError,
  LlmContextTooLongError,
  type LlmProvider,
  type LlmProviderId,
  LlmQuotaExceededError,
  LlmRateLimitedError,
  LlmRefusedError,
  LlmTimeoutError,
} from "@koklo/domain";
import type { TokenCipher } from "@koklo/github";
import {
  Invalid,
  isKitError,
  type KitAgent,
  type KitDraftOutcome,
  type KitProposalOutcome,
} from "@koklo/kit";
import {
  AiCapReachedError,
  AiNotConfiguredError,
  completerFor,
  DRAFT_BUDGETS,
  type MonthlyBudget,
  PROPOSAL_BUDGETS,
  runDraft,
  runProposal,
} from "@koklo/llm";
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

export const logEvents: AiEventSink = {
  emit: (event) => {
    logger.info({ event: event.type, organizationId: event.organizationId }, "ai engine event");
  },
};

const completerOf = (options: ProposalAgentOptions, scope: ProposalScope, usage: AiUsage) =>
  completerFor(
    {
      llm: options.llm,
      budget: options.budget,
      routing: routingStoreOf(options.db),
      credentials: pgCredentialLookup(options.db),
      cipher: options.cipher,
      events: logEvents,
      providerFor: options.providerFor,
    },
    scope,
    usage,
  );

/** The provider said no: its key, its quota, its rate or its rules (KO-805: "the provider refused"). */
const refusedByProvider = (error: unknown) =>
  error instanceof LlmAuthError ||
  error instanceof LlmQuotaExceededError ||
  error instanceof LlmRateLimitedError ||
  error instanceof LlmRefusedError;

/** The answer did not fit: cut by the output cap, past the call's time, or a prompt too long for the model. */
const tooLong = (error: unknown) =>
  error instanceof LlmTimeoutError ||
  error instanceof LlmContextTooLongError ||
  (error instanceof LlmBudgetExceededError && error.limit !== "cost");

const noKey = (error: unknown) =>
  new Invalid({
    key: "kit.error.agentUnavailable",
    message: "No AI key is usable for this organization.",
    cause: error,
  });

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
        if (error instanceof AiNotConfiguredError) throw noKey(error);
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

    /**
     * One element Koklo writes (KO-702, an `asksKoklo` operation): the agent core's `runDraft` with the organization's
     * credential, within its monthly budget and the draft's own budget by size (`DRAFT_BUDGETS`). The budget running
     * out stays `AiCapReachedError` (the doors answer it with `kit.error.aiBudgetReached`); a provider that refuses is
     * `kit.error.agentRefused`, an answer too long for the call `kit.error.agentTooLong` (KO-805), any other failure or
     * an answer out of shape `kit.error.agentFailed`, so the module keeps what it had and says why.
     */
    async draft(request): Promise<KitDraftOutcome> {
      const usage = USAGE_OF_MODULE[request.module] ?? DEFAULT_USAGE;
      try {
        const result = await runDraft(completerOf(options, scope, usage), {
          moduleInstructions: request.instructions,
          usage,
          request: request.request,
          depth: request.depth,
          sources: request.sources ?? [],
          replaces: request.replaces,
          schema: request.schema,
          budget: DRAFT_BUDGETS[request.size === "document" ? "document" : "element"],
          correlationId: randomUUID(),
        });
        if (result.status === "refused") {
          return { status: "refused", messageKey: result.messageKey };
        }
        return {
          status: "draft",
          output: result.output,
          depth: result.depth,
          notices: result.notices,
        };
      } catch (error) {
        if (error instanceof AiNotConfiguredError) throw noKey(error);
        if (error instanceof AiCapReachedError || isKitError(error)) throw error;
        if (refusedByProvider(error)) {
          throw new Invalid({
            key: "kit.error.agentRefused",
            message: "The AI provider refused the call.",
            cause: error,
          });
        }
        if (tooLong(error)) {
          throw new Invalid({
            key: "kit.error.agentTooLong",
            message: "Koklo's answer did not fit the call's budget or time.",
            cause: error,
          });
        }
        logger.warn(
          { module: request.module, organizationId: scope.organizationId, error: String(error) },
          "koklo draft failed",
        );
        throw new Invalid({
          key: "kit.error.agentFailed",
          message: "The AI provider did not answer as expected.",
          cause: error,
        });
      }
    },
  };
}
