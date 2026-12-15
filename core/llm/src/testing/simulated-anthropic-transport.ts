import type { FetchLike } from "../common/fetch-like.ts";

const REDACTED = "[redacted]";
const CHARS_PER_TOKEN = 4;
const CHUNK_BYTES = 65_536;

/** Recorded request: the key is masked; the raw value is only readable by `onRequest`. */
export interface RecordedRequest {
  readonly url: string;
  readonly method: string | undefined;
  readonly headers: Readonly<Record<string, string>>;
  readonly rawBody: string;
  readonly body: unknown;
  readonly redirect: "error" | "follow" | "manual" | undefined;
  readonly signal: AbortSignal | undefined;
}

/** `messages` response: the text is truncated to `max_tokens` (stop_reason `max_tokens`) like the API. */
export interface MessageStep {
  readonly kind: "message";
  readonly text?: string;
  readonly content?: readonly unknown[];
  readonly model?: string;
  readonly stopReason?: string | null;
  readonly usage?: unknown;
  readonly padToBytes?: number;
}
export interface HttpStep {
  readonly kind: "http";
  readonly status: number;
  readonly headers?: Readonly<Record<string, string>>;
  readonly json?: unknown;
  readonly text?: string;
}
/** Endless body (bytes read counted by `pulledBytes`): the adapter must stop by itself. */
export interface EndlessStep {
  readonly kind: "endless";
  readonly status: number;
  readonly headers?: Readonly<Record<string, string>>;
}
export type SimulatedStep =
  | MessageStep
  | HttpStep
  | EndlessStep
  | { readonly kind: "network-error"; readonly detail?: string }
  | { readonly kind: "timeout" }
  | { readonly kind: "hang" };

export interface SimulatedTransportOptions {
  /** Receives the raw headers (key included): the only way to check the key sent. */
  readonly onRequest?: (headers: Readonly<Record<string, string>>) => void;
  /** Refused keys: 401 `authentication_error` response before any step. */
  readonly rejectedKeys?: readonly string[];
  /** Model served for `message` responses without an explicit `model` (default: requested model). */
  readonly servedModel?: string;
}

export const anthropicErrorBody = (type: string, message: string): unknown => ({
  type: "error",
  error: { type, message },
});

/** Simulated transport of `POST /v1/messages`: never any network, a script of steps consumed once. */
export class SimulatedAnthropicTransport {
  readonly #options: SimulatedTransportOptions;
  readonly #steps: SimulatedStep[] = [];
  readonly #requests: RecordedRequest[] = [];
  #aborted = 0;
  #pulled = 0;

  constructor(options: SimulatedTransportOptions = {}) {
    this.#options = options;
  }

  enqueue(...steps: SimulatedStep[]): this {
    this.#steps.push(...steps);
    return this;
  }

  get requests(): readonly RecordedRequest[] {
    return [...this.#requests];
  }

  /** Calls that reached the transport. */
  calls(): number {
    return this.#requests.length;
  }

  /** Calls interrupted by their signal while waiting. */
  abortedCalls(): number {
    return this.#aborted;
  }

  /** Bytes already read in the endless bodies. */
  pulledBytes(): number {
    return this.#pulled;
  }

  readonly fetch: FetchLike = async (url, init) => {
    const headers = { ...(init.headers as Record<string, string>) };
    const rawBody = typeof init.body === "string" ? init.body : "";
    this.#options.onRequest?.(headers);
    const recorded: RecordedRequest = {
      url,
      method: init.method,
      headers: { ...headers, ...("x-api-key" in headers ? { "x-api-key": REDACTED } : {}) },
      rawBody,
      body: rawBody === "" ? undefined : JSON.parse(rawBody),
      redirect: init.redirect,
      signal: init.signal ?? undefined,
    };
    this.#requests.push(recorded);
    if (this.#options.rejectedKeys?.includes(headers["x-api-key"] ?? "")) {
      return json(401, anthropicErrorBody("authentication_error", "invalid x-api-key"));
    }
    const step = this.#steps.shift();
    if (step === undefined) {
      throw new Error("The simulated transport script is exhausted");
    }
    return this.#run(step, recorded);
  };

  async #run(step: SimulatedStep, request: RecordedRequest): Promise<Response> {
    switch (step.kind) {
      case "http":
        return http(step);
      case "message":
        return this.#message(step, request);
      case "endless":
        return this.#endless(step);
      case "network-error":
        throw new TypeError("fetch failed", { cause: new Error(step.detail ?? "ECONNRESET") });
      case "timeout":
        throw new DOMException("The operation timed out.", "TimeoutError");
      case "hang":
        return this.#hang(request.signal);
    }
  }

  #hang(signal: AbortSignal | undefined): Promise<Response> {
    return new Promise((_resolve, reject) => {
      const stop = (): void => {
        this.#aborted += 1;
        reject(signal?.reason ?? new DOMException("This operation was aborted", "AbortError"));
      };
      if (signal?.aborted) {
        stop();
      } else {
        signal?.addEventListener("abort", stop, { once: true });
      }
    });
  }

  #endless(step: EndlessStep): Response {
    const body = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        this.#pulled += CHUNK_BYTES;
        controller.enqueue(new Uint8Array(CHUNK_BYTES).fill(0x61));
      },
    });
    return new Response(body, { status: step.status, headers: step.headers });
  }

  #message(step: MessageStep, request: RecordedRequest): Response {
    const {
      max_tokens: maxTokens,
      model,
      system,
      messages,
    } = request.body as {
      max_tokens: number;
      model: string;
      system: string | { text: string }[];
      messages: { content: string | { text: string }[] }[];
    };
    const limit = maxTokens * CHARS_PER_TOKEN;
    const full = step.text ?? "";
    const cut = full.length > limit;
    const text = cut ? full.slice(0, limit) : full;
    const inputChars = charsOfText(system) + charsOfText(messages[0]?.content ?? "");
    const body = JSON.stringify({
      id: "msg_simulated",
      type: "message",
      role: "assistant",
      model: step.model ?? this.#options.servedModel ?? model,
      content: step.content ?? [{ type: "text", text }],
      stop_reason:
        step.stopReason === undefined ? (cut ? "max_tokens" : "end_turn") : step.stopReason,
      stop_sequence: null,
      usage:
        step.usage !== undefined
          ? step.usage
          : {
              input_tokens: Math.ceil(inputChars / CHARS_PER_TOKEN),
              output_tokens: Math.min(Math.ceil(text.length / CHARS_PER_TOKEN), maxTokens),
            },
    });
    const padded = step.padToBytes === undefined ? body : body.padEnd(step.padToBytes, " ");
    return new Response(padded, { status: 200, headers: { "content-type": "application/json" } });
  }
}

/** Text of a `system` field or of a content: string (direct API) or `text` blocks (SDK). */
const charsOfText = (field: string | readonly { text: string }[]): number =>
  typeof field === "string"
    ? field.length
    : field.reduce((sum, block) => sum + block.text.length, 0);

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const http = (step: HttpStep): Response =>
  new Response(step.json === undefined ? (step.text ?? "") : JSON.stringify(step.json), {
    status: step.status,
    headers: {
      ...(step.json === undefined ? {} : { "content-type": "application/json" }),
      ...step.headers,
    },
  });
