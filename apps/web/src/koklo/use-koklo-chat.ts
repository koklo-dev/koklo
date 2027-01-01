import type { KokloContext } from "@koklo/contract";
import { TIME_ZONE_HEADER } from "@koklo/kit";
import { useCallback, useEffect, useRef, useState } from "react";
import { browserTimeZone } from "../lib/api.ts";

/** The headers the streaming route answers with (`apps/api/src/koklo-agent/turns.ts`). */
export const CONVERSATION_HEADER = "x-koklo-conversation";
export const REFUSED_HEADER = "x-koklo-refused";

/** One part of a message in the thread: text, a tool call with its answer, or data such as a proposal. */
export type ChatPart =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "step-start" }
  | { readonly type: `data-${string}`; readonly data: unknown }
  | {
      readonly type: `tool-${string}`;
      readonly toolCallId: string;
      readonly state: "input-streaming" | "input-available" | "output-available" | "output-error";
      readonly input?: unknown;
      readonly output?: unknown;
      readonly errorText?: string;
    };

export interface ChatMessage {
  readonly id: string;
  readonly role: "user" | "assistant" | "system";
  readonly parts: ChatPart[];
}

export type ChatStatus = "ready" | "submitted" | "streaming" | "error";

/** A chunk of the answer: the UI message stream protocol the route speaks (server-sent events, one JSON per event). */
interface Chunk {
  readonly type: string;
  readonly id?: string;
  readonly delta?: string;
  readonly toolCallId?: string;
  readonly toolName?: string;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly errorText?: string;
  readonly data?: unknown;
  readonly messageId?: string;
}

/** The message after one more chunk of the answer. */
export function applyChunk(message: ChatMessage, chunk: Chunk): ChatMessage {
  const parts = [...message.parts];
  const toolAt = () =>
    parts.findIndex((p) => "toolCallId" in p && p.toolCallId === chunk.toolCallId);
  const tool = (patch: Partial<Extract<ChatPart, { toolCallId: string }>>) => {
    const at = toolAt();
    if (at >= 0)
      parts[at] = { ...(parts[at] as Extract<ChatPart, { toolCallId: string }>), ...patch };
    else
      parts.push({
        type: `tool-${chunk.toolName ?? "unknown"}`,
        toolCallId: chunk.toolCallId ?? "",
        state: "input-streaming",
        ...patch,
      });
  };
  switch (chunk.type) {
    case "start-step":
      parts.push({ type: "step-start" });
      break;
    case "text-start":
      parts.push({ type: "text", text: "" });
      break;
    case "text-delta": {
      const last = parts.at(-1);
      if (last?.type === "text")
        parts[parts.length - 1] = { type: "text", text: last.text + (chunk.delta ?? "") };
      else parts.push({ type: "text", text: chunk.delta ?? "" });
      break;
    }
    case "tool-input-start":
      tool({ state: "input-streaming" });
      break;
    case "tool-input-available":
      tool({ state: "input-available", input: chunk.input });
      break;
    case "tool-output-available":
      tool({ state: "output-available", output: chunk.output });
      break;
    case "tool-output-error":
    case "tool-input-error":
      tool({ state: "output-error", errorText: chunk.errorText });
      break;
    default:
      if (chunk.type.startsWith("data-") && !chunk.type.endsWith("-transient")) {
        parts.push({ type: chunk.type as `data-${string}`, data: chunk.data });
      }
  }
  return { ...message, parts };
}

/** The chunks of a server-sent event stream, as they arrive. */
async function* chunksOf(body: ReadableStream<Uint8Array>): AsyncGenerator<Chunk> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const events = function* (final: boolean) {
    const blocks = buffer.split("\n\n");
    buffer = final ? "" : (blocks.pop() ?? "");
    for (const block of blocks) {
      const data = block
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (data !== "" && data !== "[DONE]") yield JSON.parse(data) as Chunk;
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    yield* events(false);
  }
  yield* events(true);
}

export interface KokloChatOptions {
  readonly projectId: string;
  /** The conversation this thread continues; undefined starts one, whose id comes back with the first answer. */
  readonly conversationId: string | undefined;
  /** What the person has open: read at each send. */
  readonly context: () => KokloContext | undefined;
  readonly initialMessages: ChatMessage[];
  /** The answer's headers arrived: the conversation exists (and the message may have been refused). */
  readonly onStarted: (conversationId: string, refused: boolean) => void;
  readonly onFinished: () => void;
}

/**
 * One thread with Koklo (KO-206). The route takes the person's new message only: the server holds the conversation, so
 * what the screen sends is the text, the project, the conversation and where the person is. The route is the second
 * half of `koklo.openTurn`, which makes every check before it streams. The answer is read here, chunk by chunk, so the
 * web app needs no AI SDK (ADR 0011).
 *
 * A thread belongs to one conversation: when it goes away (another conversation picked, the panel closed) its request
 * is aborted and nothing it still holds touches the screen, the list or the callbacks again.
 */
export function useKokloChat(options: KokloChatOptions) {
  const [messages, setMessages] = useState<ChatMessage[]>(options.initialMessages);
  const [status, setStatus] = useState<ChatStatus>("ready");
  const [error, setError] = useState<Error | undefined>(undefined);
  const conversation = useRef(options.conversationId);
  const latest = useRef(options);
  latest.current = options;
  const aborter = useRef<AbortController | undefined>(undefined);
  const alive = useRef(true);
  const lastText = useRef("");
  const counter = useRef(0);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      aborter.current?.abort();
    };
  }, []);

  const send = useCallback(async (text: string, again: boolean) => {
    lastText.current = text;
    counter.current += 1;
    const user: ChatMessage = {
      id: `local-user-${counter.current}`,
      role: "user",
      parts: [{ type: "text", text }],
    };
    let answer: ChatMessage = {
      id: `local-koklo-${counter.current}`,
      role: "assistant",
      parts: [],
    };
    setError(undefined);
    setStatus("submitted");
    // A retry sends the same message again: it is already in the thread, and the server keeps it once.
    setMessages((all) => (again ? withoutAnswerAfterLastUser(all) : [...all, user]));
    const controller = new AbortController();
    aborter.current = controller;
    // Whatever this request still holds after the thread left, or after another request began, is ignored.
    const current = () => alive.current && aborter.current === controller;
    try {
      const context = latest.current.context();
      const response = await fetch("/api/koklo/chat", {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", [TIME_ZONE_HEADER]: browserTimeZone() },
        body: JSON.stringify({
          projectId: latest.current.projectId,
          ...(conversation.current ? { conversationId: conversation.current } : {}),
          message: text,
          ...(again ? { retry: true } : {}),
          ...(context ? { context } : {}),
        }),
      });
      if (!response.ok) throw new Error(await response.text());
      const id = response.headers.get(CONVERSATION_HEADER);
      if (id) {
        conversation.current = id;
        if (current()) latest.current.onStarted(id, response.headers.get(REFUSED_HEADER) === "1");
      }
      if (!response.body) throw new Error("");
      if (current()) setStatus("streaming");
      for await (const chunk of chunksOf(response.body)) {
        if (chunk.type === "error") throw new Error(failureOfStream(chunk.errorText));
        if (!current()) return;
        answer = applyChunk(answer, chunk);
        const shown = answer;
        setMessages((all) => [...all.filter((one) => one.id !== shown.id), shown]);
      }
      if (!current()) return;
      setStatus("ready");
      latest.current.onFinished();
    } catch (cause) {
      if (!current()) return;
      if (controller.signal.aborted) {
        setStatus("ready");
        latest.current.onFinished();
      } else {
        setError(cause instanceof Error ? cause : new Error(String(cause)));
        setStatus("error");
      }
    } finally {
      if (aborter.current === controller) aborter.current = undefined;
    }
  }, []);

  /** Koklo's own sentence the server wrote into the conversation (a card's outcome), shown without a model turn. */
  const addNote = useCallback((text: string) => {
    counter.current += 1;
    const note: ChatMessage = {
      id: `local-note-${counter.current}`,
      role: "assistant",
      parts: [{ type: "text", text }],
    };
    setMessages((all) => [...all, note]);
  }, []);

  const sendMessage = useCallback(({ text }: { text: string }) => send(text, false), [send]);
  const stop = useCallback(() => aborter.current?.abort(), []);
  const retry = useCallback(() => send(lastText.current, true), [send]);
  /** The conversation the thread is in now: the one it opened on, or the one its first answer started. */
  const conversationId = useCallback(() => conversation.current, []);
  return { messages, status, error, sendMessage, stop, retry, addNote, conversationId };
}

/**
 * The error of a stream that failed after it began, in the shape of the route's own error bodies: the server sends a
 * Kit key (why the provider failed, such as a rate limit), which the thread translates like any of its answers. An
 * unexpected failure keeps the thread's own sentence.
 */
export function failureOfStream(errorText: string | undefined): string {
  const known = errorText?.startsWith("kit.") && errorText !== "kit.error.unexpected";
  return known ? JSON.stringify({ key: errorText }) : (errorText ?? "");
}

/** The thread up to the person's last message: what a failed attempt left after it is dropped before trying again. */
function withoutAnswerAfterLastUser(all: ChatMessage[]): ChatMessage[] {
  const at = all.map((one) => one.role).lastIndexOf("user");
  return at < 0 ? all : all.slice(0, at + 1);
}
