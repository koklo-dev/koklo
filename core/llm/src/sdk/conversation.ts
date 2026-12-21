import type { Trusted } from "@koklo/domain";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  type LanguageModel,
  readUIMessageStream,
  type UIMessage,
} from "ai";
import { createKokloAgent } from "./koklo-agent-loop.ts";
import type { LlmToolSet } from "./operation-tools.ts";

/** The SDK's language model, for the code outside this package that only passes it on. */
export type KokloLanguageModel = LanguageModel;

/** A message of a conversation as the screen and the stream carry it: parts of text, operation calls and their results. */
export type KokloUiMessage = UIMessage;

/** What one turn of the conversation spent, summed over the steps of the agent loop. */
export interface KokloTurnUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/** How a turn ended: the message Koklo wrote (possibly partial when the person stopped it) and what it spent. */
export interface KokloTurnOutcome {
  readonly message: KokloUiMessage;
  /** The person stopped the answer (or left): what was written so far is kept. */
  readonly aborted: boolean;
  readonly usage: KokloTurnUsage;
}

export interface KokloTurnRun {
  readonly model: LanguageModel;
  /** The shared frame and the person's context, written by Koklo (never the person's words). */
  readonly instructions: Trusted;
  readonly tools: LlmToolSet;
  /** The whole conversation so far, the person's new message last. */
  readonly messages: readonly KokloUiMessage[];
  readonly abortSignal?: AbortSignal | undefined;
  /** Fewer steps and shorter answers than the default, for a session that must stay cheap (a client's, KO-308). */
  readonly limits?: { readonly maxSteps: number; readonly maxOutputTokens: number } | undefined;
  /**
   * Called as each step (one model call) finishes, whatever happens to the turn after: meter the tokens here, so a
   * stopped or failed turn is counted for the steps that completed, apart from storing the answer.
   */
  readonly onStepUsage?: ((usage: KokloTurnUsage) => Promise<void> | void) | undefined;
  /** Called once the answer is complete or stopped, before the stream ends: store it here. */
  readonly onFinish?: ((outcome: KokloTurnOutcome) => Promise<void> | void) | undefined;
}

/**
 * The UI message stream of one turn (KO-206): the agent loop (`createKokloAgent`) over the person's tools, streamed in
 * the AI SDK's UI message protocol, which the screen's thread reads. Stopping (the abort signal) ends the stream and still calls
 * `onFinish` with what was written. The pasted-key guard (ADR 0012) and the permission, budget and ownership checks run
 * before this, in the operation that opens the turn: nothing here decides who may ask.
 */
export async function streamKokloTurn(run: KokloTurnRun): Promise<ReadableStream<unknown>> {
  const agent = createKokloAgent({
    model: run.model,
    instructions: run.instructions,
    tools: run.tools,
    ...(run.limits ?? {}),
  });
  const original = [...run.messages];
  const modelMessages = await convertToModelMessages(original, {
    tools: run.tools,
    ignoreIncompleteToolCalls: true,
  });
  const { onStepUsage } = run;
  const result = await agent.stream({
    messages: modelMessages,
    ...(onStepUsage
      ? {
          onStepFinish: async (step) => {
            await onStepUsage({
              inputTokens: step.usage?.inputTokens ?? 0,
              outputTokens: step.usage?.outputTokens ?? 0,
            });
          },
        }
      : {}),
    ...(run.abortSignal ? { abortSignal: run.abortSignal } : {}),
  });
  return result.toUIMessageStream({
    originalMessages: original,
    onError: () => "kit.error.unexpected",
    onFinish: async ({ responseMessage, isAborted }) => {
      if (!run.onFinish) return;
      let usage: KokloTurnUsage = { inputTokens: 0, outputTokens: 0 };
      try {
        const total = await result.totalUsage;
        usage = { inputTokens: total.inputTokens ?? 0, outputTokens: total.outputTokens ?? 0 };
      } catch {
        // A turn that failed before any model call spent nothing.
      }
      await run.onFinish({ message: responseMessage, aborted: isAborted, usage });
    },
  });
}

/** The whole answer of one turn, without streaming: the same loop, read to its end (the `koklo.ask` operation). */
export async function generateKokloTurn(run: KokloTurnRun): Promise<KokloTurnOutcome> {
  let outcome: KokloTurnOutcome | undefined;
  const stream = await streamKokloTurn({
    ...run,
    onFinish: async (done) => {
      outcome = done;
      await run.onFinish?.(done);
    },
  });
  let last: KokloUiMessage | undefined;
  for await (const message of readUIMessageStream({ stream: stream as never })) last = message;
  if (!outcome) {
    if (!last) throw new Error("The turn gave no message.");
    outcome = { message: last, aborted: false, usage: { inputTokens: 0, outputTokens: 0 } };
  }
  return outcome;
}

/** The HTTP answer of a streamed turn, in the protocol the screen's thread reads (server-sent events). */
export function kokloTurnResponse(stream: ReadableStream<unknown>, init?: ResponseInit): Response {
  return createUIMessageStreamResponse({ stream: stream as never, ...init });
}

/** A turn that ran no model, answered by a sentence of Koklo's own: the same protocol, one text message. */
export function kokloTextResponse(text: string, init?: ResponseInit): Response {
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      writer.write({ type: "text-start", id: "notice" });
      writer.write({ type: "text-delta", id: "notice", delta: text });
      writer.write({ type: "text-end", id: "notice" });
    },
  });
  return createUIMessageStreamResponse({ stream, ...init });
}
