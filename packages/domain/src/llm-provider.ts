import type { LlmServingProviderId } from "./llm-provider-id.ts";
import type { LlmRequest, LlmResponse, LlmStopReason, LlmUsage } from "./llm-request.ts";

/** Event of a text stream: `text` chunks, then a single `end`. */
export type LlmStreamEvent =
  | { readonly type: "text"; readonly text: string }
  | {
      readonly type: "end";
      readonly stop: LlmStopReason;
      readonly usage: LlmUsage;
      readonly provider: LlmServingProviderId;
      readonly model: string;
    };

/** Multi-provider port: stateless, without tools; `stream` only returns text (never JSON). */
export interface LlmProvider {
  readonly id: LlmServingProviderId;
  complete(request: LlmRequest): Promise<LlmResponse>;
  /** Same guards as `complete` (thrown on the first read); `json` output refused. */
  stream(request: LlmRequest): AsyncIterable<LlmStreamEvent>;
}
