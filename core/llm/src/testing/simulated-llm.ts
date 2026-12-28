import type { LlmProvider, LlmRequest, LlmResponse, LlmStreamEvent } from "@koklo/domain";
import { FakeLlm } from "@koklo/domain/testing";
import {
  DEFAULT_RECORDED_ANSWER,
  RECORDED_ANSWERS,
  type RecordedAnswer,
} from "./recorded-answers.ts";

/** The model the simulated AI says it served. */
export const SIMULATED_MODEL = "koklo-simulated";

/**
 * The simulated AI of `KOKLO_LLM=fake` (KO-016): `FakeLlm` from `@koklo/domain/testing`, answering each call with the
 * answer recorded for its purpose (`trace.purpose`, an AI usage such as `ticket_breakdown`). Deterministic, no key, no
 * network; the budget, truncation and streaming rules are `FakeLlm`'s. Wired by the development stack only.
 */
export class SimulatedLlm implements LlmProvider {
  readonly id = "fake" as const;
  readonly #answers: Readonly<Record<string, RecordedAnswer>>;

  constructor(extra: Readonly<Record<string, RecordedAnswer>> = {}) {
    this.#answers = { ...RECORDED_ANSWERS, ...extra };
  }

  /** The recorded answer for a purpose (`ticket_breakdown` or `ticket-breakdown`), or the neutral one. */
  answerFor(purpose: string): RecordedAnswer {
    const usage = purpose.replaceAll("-", "_");
    return Object.hasOwn(this.#answers, usage)
      ? (this.#answers[usage] as RecordedAnswer)
      : DEFAULT_RECORDED_ANSWER;
  }

  /** A malformed request still reaches `FakeLlm`, which refuses it with its typed error. */
  #fakeFor(request: LlmRequest): FakeLlm {
    const purpose: unknown = request?.trace?.purpose;
    const answer = this.answerFor(typeof purpose === "string" ? purpose : "");
    const system = (request?.prompt as { system?: unknown } | undefined)?.system;
    const variant =
      typeof system === "string"
        ? answer.byInstructions?.find((entry) => system.includes(entry.contains))
        : undefined;
    const computed = answer.respond?.({
      system: typeof system === "string" ? system : "",
      text: JSON.stringify(request?.prompt ?? {}),
    });
    const json = computed ?? (variant ? variant.json : (answer.json ?? {}));
    const reply = request?.output?.kind === "json" ? json : answer.text;
    return FakeLlm.replying(reply, { servedModel: SIMULATED_MODEL });
  }

  complete(request: LlmRequest): Promise<LlmResponse> {
    return this.#fakeFor(request).complete(request);
  }

  stream(request: LlmRequest): AsyncIterable<LlmStreamEvent> {
    return this.#fakeFor(request).stream(request);
  }
}
