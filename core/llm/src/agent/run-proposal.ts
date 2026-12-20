import {
  type AiUsage,
  type FramedPrompt,
  framePrompt,
  joinTrusted,
  type LlmBudget,
  type LlmOutputSpec,
  type LlmResponse,
  type LlmTrace,
  type Trusted,
  Untrusted,
  validateLlmOutput,
} from "@koklo/domain";
import { type ProposalDepth, proposalDepthOf } from "./depth.ts";
import { sharedFrameOf } from "./frame.ts";
import {
  guardAgainstPastedKey,
  type KeyGuardRefusal,
  SOURCE_LEFT_OUT_MESSAGE_KEY,
} from "./key-guard.ts";
import {
  PROPOSAL_OUTPUT_SCHEMA,
  type ProposalOutput,
  parseProposalOutput,
} from "./proposal-output.ts";

/** What the core asks of the model: one call. The caller (API) adds the organization's key, model and budget check. */
export interface ProposalCall {
  readonly usage: AiUsage;
  readonly prompt: FramedPrompt;
  readonly output: LlmOutputSpec;
  readonly budget: LlmBudget;
  readonly trace: LlmTrace;
}

/** One model call; the API implements it with the organization's key (router) or the simulated AI. */
export type ProposalCompleter = (call: ProposalCall) => Promise<LlmResponse>;

export interface ProposalRequest {
  /** The module's instructions (`trusted` template), added after the shared frame. */
  readonly moduleInstructions: Trusted;
  readonly usage: AiUsage;
  /** What the person typed. Data, never an instruction. */
  readonly request: string;
  /** Absent means "The essentials". */
  readonly depth?: ProposalDepth | undefined;
  /** Project content the module hands in (spec text, pages): data, never an instruction. */
  readonly sources?: readonly string[];
  /** "Go further": titles already proposed. Makes this a new run. */
  readonly alreadyProposed?: readonly string[];
  readonly budget: LlmBudget;
  readonly correlationId: string;
  /** Unpredictable per call; generated when absent. */
  readonly nonce?: string;
}

export type ProposalResult =
  | {
      readonly status: "proposal";
      readonly output: ProposalOutput;
      readonly depth: ProposalDepth;
      /** Message keys the person should read next to the proposal (a source that held a key was left out). */
      readonly notices: readonly (typeof SOURCE_LEFT_OUT_MESSAGE_KEY)[];
    }
  | ({ readonly status: "refused" } & KeyGuardRefusal);

const newNonce = (): string =>
  Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");

/**
 * The agent's proposal run, shared by all modules (KO-204): refuses a pasted AI key in the person's request before anything else (a source holding one is left out), frames the
 * request and the project's content as untrusted data (ADR 0011), makes ONE call, then applies the proportion rule to
 * what comes back. The result is a proposal; nothing is written.
 */
export async function runProposal(
  complete: ProposalCompleter,
  input: ProposalRequest,
): Promise<ProposalResult> {
  // The person's own message holding a key is refused as a whole. A source (project content) or an already proposed
  // title that holds one is only left out of the run, with its own notice: the person did not paste it.
  const guard = guardAgainstPastedKey(input.request);
  if (guard.refused) return { status: "refused", ...guard };
  const clean = (texts: readonly string[] | undefined): string[] =>
    (texts ?? []).filter((text) => !guardAgainstPastedKey(text).refused);
  const sources = clean(input.sources);
  const alreadyProposed = clean(input.alreadyProposed);
  const leftOut =
    sources.length < (input.sources?.length ?? 0) ||
    alreadyProposed.length < (input.alreadyProposed?.length ?? 0);
  const depth = proposalDepthOf(input.depth);
  const further = alreadyProposed.length > 0;
  const data: Untrusted[] = [
    new Untrusted("user-input", input.request),
    ...sources.map((source) => new Untrusted("spec-file", source)),
    ...(further ? [new Untrusted("model-output", alreadyProposed.join("\n"))] : []),
  ];
  const prompt = framePrompt({
    instructions: joinTrusted(...sharedFrameOf(depth, further), input.moduleInstructions),
    data,
    nonce: input.nonce ?? newNonce(),
  });
  const response = await complete({
    usage: input.usage,
    prompt,
    output: { kind: "json", schema: PROPOSAL_OUTPUT_SCHEMA },
    budget: input.budget,
    trace: { purpose: "koklo-proposal", correlationId: input.correlationId },
  });
  const validated = validateLlmOutput(response.output, (raw) => parseProposalOutput(raw, depth));
  return {
    status: "proposal",
    output: validated.value,
    depth,
    notices: leftOut ? [SOURCE_LEFT_OUT_MESSAGE_KEY] : [],
  };
}
