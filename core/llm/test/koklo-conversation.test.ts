import { trusted } from "@koklo/domain";
import { readUIMessageStream, type UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import {
  generateKokloTurn,
  type KokloTurnOutcome,
  operationToolsOf,
  streamKokloTurn,
} from "../src/index.ts";
import { simulatedConversationModel } from "../src/testing/index.ts";

const say = (text: string): UIMessage => ({
  id: "m1",
  role: "user",
  parts: [{ type: "text", text }],
});

const instructions = trusted`You are Koklo.`;
const tools = operationToolsOf([], async () => ({}));
const textOf = (message: UIMessage) =>
  message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");

describe("Koklo conversation turn (KO-206)", () => {
  it("streams the answer in the UI message protocol and reports what it spent", async () => {
    let outcome: KokloTurnOutcome | undefined;
    const stream = await streamKokloTurn({
      model: simulatedConversationModel(),
      instructions,
      tools,
      messages: [say("Hello there")],
      onFinish: (done) => {
        outcome = done;
      },
    });
    let last: UIMessage | undefined;
    for await (const message of readUIMessageStream({ stream: stream as never })) last = message;
    expect(textOf(last as UIMessage)).toBe("Simulated Koklo: Hello there");
    expect(outcome?.aborted).toBe(false);
    expect(outcome?.usage).toEqual({ inputTokens: 12, outputTokens: 8 });
    expect(textOf(outcome?.message as UIMessage)).toBe("Simulated Koklo: Hello there");
  });

  it("keeps what was written when the person stops the answer", async () => {
    const stop = new AbortController();
    const outcomes: KokloTurnOutcome[] = [];
    const stream = await streamKokloTurn({
      model: simulatedConversationModel(),
      instructions,
      tools,
      messages: [say("a slow one")],
      abortSignal: stop.signal,
      onFinish: (done) => {
        outcomes.push(done);
      },
    });
    const reader = stream.getReader();
    await reader.read();
    await reader.read();
    stop.abort();
    for (;;) {
      try {
        if ((await reader.read()).done) break;
      } catch {
        break;
      }
    }
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]?.aborted).toBe(true);
    expect(textOf((outcomes[0] as KokloTurnOutcome).message).split(" ").length).toBeLessThan(200);
  });

  it("reads a whole turn without streaming", async () => {
    const done = await generateKokloTurn({
      model: simulatedConversationModel(),
      instructions,
      tools,
      messages: [say("Ping")],
    });
    expect(textOf(done.message)).toBe("Simulated Koklo: Ping");
  });
});
