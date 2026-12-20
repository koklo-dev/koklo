import { trusted } from "@koklo/domain";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { createKokloAgent, operationToolsOf } from "../src/index.ts";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

describe("Koklo agent loop (KO-204)", () => {
  it("calls an operation tool, then answers, without network", async () => {
    const executed: unknown[] = [];
    const tools = operationToolsOf(
      [
        {
          name: "idea_get",
          operationId: "idea.get",
          description: "Read an idea page.",
          inputSchema: { type: "object", properties: {} },
          effect: "read",
        },
      ],
      async (call) => {
        executed.push(call.operationId);
        return { page: "Besoin" };
      },
    );
    let step = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        step += 1;
        return step === 1
          ? {
              content: [{ type: "tool-call", toolCallId: "c1", toolName: "idea_get", input: "{}" }],
              finishReason: { unified: "tool-calls", raw: undefined },
              usage,
              warnings: [],
            }
          : {
              content: [{ type: "text", text: "Done." }],
              finishReason: { unified: "stop", raw: undefined },
              usage,
              warnings: [],
            };
      },
    });
    const agent = createKokloAgent({ model, instructions: trusted`Be brief.`, tools });
    const result = await agent.generate({ prompt: "Read the page" });
    expect(executed).toEqual(["idea.get"]);
    expect(result.text).toBe("Done.");
  });
});
