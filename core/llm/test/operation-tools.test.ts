import { generateText, isStepCount } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import {
  type OperationToolCall,
  type OperationToolDescriptor,
  operationToolsOf,
} from "../src/index.ts";

/**
 * Operations as AI SDK tools (KO-005): the caller gives plain descriptors and one callback; a scripted model drives the
 * SDK's own `generateText` loop, so the tools are exercised as a conversation will use them, without network.
 */

const seal: OperationToolDescriptor = {
  name: "example_seal",
  operationId: "example.seal",
  description: "Seals the greetings of a project.",
  inputSchema: {
    type: "object",
    properties: { projectId: { type: "string" }, name: { type: "string" } },
    required: ["projectId", "name"],
  },
  effect: "irreversible",
};
const hello: OperationToolDescriptor = {
  name: "example_hello",
  operationId: "example.hello",
  description: "Says hello.",
  inputSchema: { type: "object", properties: {} },
  effect: "read",
};

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

/** A model that calls one tool, then answers once it has read the result. */
function modelCalling(toolName: string, input: unknown) {
  return new MockLanguageModelV4({
    doGenerate: [
      {
        content: [
          { type: "tool-call", toolCallId: "call-1", toolName, input: JSON.stringify(input) },
        ],
        finishReason: { unified: "tool-calls", raw: undefined },
        usage,
        warnings: [],
      },
      {
        content: [{ type: "text", text: "Done." }],
        finishReason: { unified: "stop", raw: undefined },
        usage,
        warnings: [],
      },
    ],
  });
}

describe("operationToolsOf", () => {
  it("makes one tool per descriptor, described by its summary, with the operation in its metadata", () => {
    const tools = operationToolsOf([hello, seal], async () => null);

    expect(Object.keys(tools)).toEqual(["example_hello", "example_seal"]);
    expect(tools.example_seal).toMatchObject({
      description: seal.description,
      metadata: { operationId: "example.seal", effect: "irreversible" },
    });
  });

  it("runs the model's call through the callback and gives the model its result", async () => {
    const calls: OperationToolCall[] = [];
    const tools = operationToolsOf([hello, seal], async (call) => {
      calls.push(call);
      return { status: "done", output: { sealed: true } };
    });
    const model = modelCalling("example_seal", { projectId: "p1", name: "Awa" });

    const result = await generateText({
      model,
      tools,
      prompt: "Seal the greetings.",
      stopWhen: isStepCount(2),
    });

    expect(calls).toEqual([
      {
        name: "example_seal",
        operationId: "example.seal",
        input: { projectId: "p1", name: "Awa" },
      },
    ]);
    const [called] = result.steps.flatMap((step) => step.toolResults);
    expect(called?.output).toEqual({ status: "done", output: { sealed: true } });
    expect(result.text).toBe("Done.");
    const [step] = model.doGenerateCalls;
    const offered = step?.tools?.find((tool) => tool.name === "example_seal");
    expect(offered).toMatchObject({
      description: seal.description,
      inputSchema: seal.inputSchema,
    });
  });

  it("keeps its own copy of each schema", () => {
    const properties: Record<string, unknown> = {};
    const tools = operationToolsOf(
      [{ ...hello, inputSchema: { type: "object", properties } }],
      async () => null,
    );
    properties.late = { type: "string" };

    expect(JSON.stringify(tools.example_hello?.inputSchema)).not.toContain("late");
  });

  it("refuses two tools of the same name", () => {
    expect(() => operationToolsOf([hello, hello], async () => null)).toThrow(
      "Two operation tools are named example_hello.",
    );
  });
});
