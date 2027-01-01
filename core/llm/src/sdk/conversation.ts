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
import { type KokloTurnFailure, kokloTurnFailureOf } from "./turn-failure.ts";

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
  /** Called when the model call failed (after the SDK's retries), with what the person can act on: log it here. */
  readonly onFailure?: ((failure: KokloTurnFailure) => void) | undefined;
}

/**
 * The tools with a cache mark on the last one (Anthropic prompt caching; other providers ignore it). Every step of
 * every turn sends the same tool descriptions, tens of thousands of tokens: cached, they cost a tenth and do not count
 * against the key's per-minute input limit, which a second message sent right after a turn of several steps exceeded.
 */
function withCachedTools(tools: LlmToolSet): LlmToolSet {
  const names = Object.keys(tools);
  const last = names.at(-1);
  if (last === undefined) return tools;
  const tool = tools[last] as LlmToolSet[string];
  return {
    ...tools,
    [last]: {
      ...tool,
      providerOptions: {
        ...tool.providerOptions,
        anthropic: { ...tool.providerOptions?.anthropic, cacheControl: { type: "ephemeral" } },
      },
    },
  };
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
    tools: withCachedTools(run.tools),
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
  let failed: KokloTurnFailure | undefined;
  return result.toUIMessageStream({
    originalMessages: original,
    // The person reads a Kit key, never the provider's message; the reason is logged by the caller.
    // The SDK can report the same failure again as the stream ends: the first report is the cause, and the only one.
    onError: (error) => {
      if (failed) return failed.key;
      failed = kokloTurnFailureOf(error);
      run.onFailure?.(failed);
      return failed.key;
    },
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
