import { MockLanguageModelV4 } from "ai/test";

/** The model the simulated conversation says it served. */
export const SIMULATED_CONVERSATION_MODEL = "koklo-simulated-conversation";

type Part = { readonly type: string; readonly [key: string]: unknown };
type PromptMessage = { readonly role: string; readonly content: unknown };

const partsOf = (message: PromptMessage | undefined): readonly Part[] =>
  message !== undefined && Array.isArray(message.content) ? (message.content as Part[]) : [];

const textOf = (message: PromptMessage | undefined): string =>
  typeof message?.content === "string"
    ? message.content
    : partsOf(message)
        .filter((part) => part.type === "text")
        .map((part) => String(part.text ?? ""))
        .join("");

/** The JSON a tool result carried, whatever shape the SDK wrapped it in. */
function resultOf(part: Part): { readonly toolName: string; readonly value: unknown } {
  const output = part.output as { readonly type?: string; readonly value?: unknown } | undefined;
  return { toolName: String(part.toolName ?? ""), value: output?.value };
}

const USAGE = {
  inputTokens: { total: 12, noCache: 12, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 8, text: 8, reasoning: 0 },
} as const;

/** What the simulated model decides for the prompt it was given: a tool call or the words of an answer. */
type Decision =
  | { readonly kind: "text"; readonly text: string; readonly slow: boolean }
  | { readonly kind: "tool"; readonly name: string; readonly input: unknown };

const field = (system: string, label: string): string | undefined =>
  new RegExp(`^${label}: (\\S+)`, "m").exec(system)?.[1];

/**
 * The simulated Koklo conversation (`KOKLO_LLM=fake`, KO-206): no network, no key, deterministic. It reads what the
 * person said and where they were (the context block the server writes before their message) and answers in a few fixed ways:
 * - "rephrase" with the Idea open on a page: reads the idea (`idea_get`), then rewrites that page (`idea_updatePage`);
 * - "call <tool> <json>": calls that tool with that input, then says what came back;
 * - a message with "slow": many short words, one by one, so that a stop can cut the answer;
 * - anything else: a short sentence that repeats the question.
 */
function decide(
  prompt: readonly PromptMessage[],
  tools: ReadonlySet<string>,
  context: string,
): Decision {
  const french = /^Language: fr/m.test(context);
  const system = context;
  const last = prompt.at(-1);
  const projectId = field(system, "Project id");
  const app = field(system, "Open app");
  const route = field(system, "Open route");
  const page = app === "idea" && route !== undefined ? route.replace(/^\//, "") || "besoin" : null;
  if (last?.role === "tool") {
    const { toolName, value } = resultOf(partsOf(last).at(-1) ?? { type: "" });
    const result = value as { status?: string; output?: Record<string, unknown> } | undefined;
    if (toolName === "idea_get" && page && projectId && result?.status === "done") {
      const pages = (result.output?.pages ?? []) as {
        id: string;
        contentMd: string;
        version: number | null;
      }[];
      const current = pages.find((item) => item.id === page);
      if (current && current.contentMd.trim() !== "" && tools.has("idea_updatePage")) {
        return {
          kind: "tool",
          name: "idea_updatePage",
          input: {
            projectId,
            page,
            contentMd: `${french ? "Reformulé" : "Rephrased"} : ${current.contentMd.trim()}`,
            baseVersion: current.version,
          },
        };
      }
      return {
        kind: "text",
        slow: false,
        text: french
          ? "Cette page est vide, rien à reformuler."
          : "This page is empty: nothing to rephrase.",
      };
    }
    if (toolName === "idea_updatePage") {
      const done = (value as { status?: string } | undefined)?.status === "done";
      return {
        kind: "text",
        slow: false,
        text: done
          ? french
            ? `J'ai reformulé la page « ${page} ».`
            : `I rephrased the "${page}" page.`
          : french
            ? "Je n'ai pas pu écrire la page."
            : "I could not write the page.",
      };
    }
    const status = (value as { status?: string } | undefined)?.status;
    if (status === "confirmation") {
      return {
        kind: "text",
        slow: false,
        text: french ? "J'attends votre confirmation." : "Waiting for your confirmation.",
      };
    }
    return { kind: "text", slow: false, text: french ? "C'est fait." : "Done." };
  }
  const said = textOf(last).trim();
  // "call <tool> <json>" runs that tool as asked: a script for a test or a demo, with no guessing.
  const scripted = /^call (\w+) (\{.*\})$/s.exec(said);
  if (scripted?.[1] && scripted[2] && tools.has(scripted[1])) {
    try {
      return { kind: "tool", name: scripted[1], input: JSON.parse(scripted[2]) };
    } catch {
      // Not JSON: answered as a plain message.
    }
  }
  if (/rephras|reformul/i.test(said) && page && projectId && tools.has("idea_get")) {
    return { kind: "tool", name: "idea_get", input: { projectId } };
  }
  if (/\bslow\b/i.test(said)) {
    return { kind: "text", slow: true, text: Array.from({ length: 200 }, () => "word").join(" ") };
  }
  return {
    kind: "text",
    slow: false,
    text: french ? `Koklo simulé : ${said}` : `Simulated Koklo: ${said}`,
  };
}

/**
 * A language model for the conversation that answers from `decide`: the simulated AI of `KOKLO_LLM=fake` and the
 * tests that need a conversation without a provider. The usage it reports is fixed, so a test can count calls.
 */
export function simulatedConversationModel() {
  return new MockLanguageModelV4({
    provider: "fake",
    modelId: SIMULATED_CONVERSATION_MODEL,
    doStream: async (options) => {
      const prompt = options.prompt as unknown as readonly PromptMessage[];
      const tools = new Set((options.tools ?? []).map((tool) => String(tool.name)));
      // The server's context block (where the person is) rides in a user message.
      const context = prompt
        .filter((message) => message.role === "user")
        .map(textOf)
        .join("\n");
      const decision = decide(prompt, tools, context);
      const signal = options.abortSignal;
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue({ type: "stream-start", warnings: [] });
          if (decision.kind === "tool") {
            controller.enqueue({
              type: "tool-call",
              toolCallId: `call-${prompt.length}`,
              toolName: decision.name,
              input: JSON.stringify(decision.input),
            });
            controller.enqueue({
              type: "finish",
              usage: USAGE,
              finishReason: { unified: "tool-calls", raw: "tool_use" },
            });
            controller.close();
            return;
          }
          controller.enqueue({ type: "text-start", id: "t" });
          const words = decision.text.split(" ");
          for (const [index, word] of words.entries()) {
            if (signal?.aborted) break;
            controller.enqueue({
              type: "text-delta",
              id: "t",
              delta: index === 0 ? word : ` ${word}`,
            });
            if (decision.slow) await new Promise((resolve) => setTimeout(resolve, 15));
          }
          controller.enqueue({ type: "text-end", id: "t" });
          controller.enqueue({
            type: "finish",
            usage: USAGE,
            finishReason: { unified: "stop", raw: "stop" },
          });
          controller.close();
        },
      });
      return { stream };
    },
  });
}

/** What each model call of `stoppableConversationModel` reports as spent. */
const STEP_USAGE = {
  inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 40, text: 40, reasoning: 0 },
} as const;

/** What one finished step of `stoppableConversationModel` spent, to compare with what a test finds metered. */
export const STOPPABLE_STEP_TOKENS = { inputTokens: 100, outputTokens: 40 } as const;

/**
 * A conversation model for the tests of stopping a turn: its first call is a tool call (a finished step that reports
 * `STOPPABLE_STEP_TOKENS`), and its second starts an answer and then waits until the turn is stopped, so that the
 * answer is cut after one finished step.
 */
export function stoppableConversationModel(call: {
  readonly name: string;
  readonly input: unknown;
}) {
  return new MockLanguageModelV4({
    provider: "fake",
    modelId: SIMULATED_CONVERSATION_MODEL,
    doStream: async (options) => {
      const prompt = options.prompt as unknown as readonly PromptMessage[];
      const afterTool = prompt.some((message) => message.role === "tool");
      const signal = options.abortSignal;
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue({ type: "stream-start", warnings: [] });
          if (!afterTool) {
            controller.enqueue({
              type: "tool-call",
              toolCallId: "call-1",
              toolName: call.name,
              input: JSON.stringify(call.input),
            });
            controller.enqueue({
              type: "finish",
              usage: STEP_USAGE,
              finishReason: { unified: "tool-calls", raw: "tool_use" },
            });
            controller.close();
            return;
          }
          controller.enqueue({ type: "text-start", id: "t" });
          controller.enqueue({ type: "text-delta", id: "t", delta: "Working" });
          await new Promise<void>((resolve) => {
            if (signal?.aborted) resolve();
            signal?.addEventListener("abort", () => resolve(), { once: true });
          });
          controller.close();
        },
      });
      return { stream };
    },
  });
}
