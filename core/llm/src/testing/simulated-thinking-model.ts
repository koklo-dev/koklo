import { MockLanguageModelV4 } from "ai/test";
import {
  SIMULATED_CONVERSATION_MODEL,
  simulatedConversationModel,
} from "./simulated-language-model.ts";

/** The error Anthropic answers when a thinking block's prefix changed (preserved thinking, Claude 5 models). */
export const THINKING_PREFIX_ERROR =
  "Invalid `signature` in `thinking` block. The block is bound to a different conversation.";

/** What Anthropic binds a thinking block to: the tools, then every message and block sent before it. */
function prefixSignature(tools: readonly unknown[], before: readonly unknown[]): string {
  let hash = 0;
  for (const char of JSON.stringify([tools, before])) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return `sig-${(hash >>> 0).toString(16)}`;
}

interface PromptPart {
  readonly type: string;
  readonly providerOptions?: { readonly anthropic?: { readonly signature?: unknown } };
}

/**
 * The simulated conversation with Anthropic's preserved thinking (Claude 5 models): each answer starts with a thinking
 * block signed with everything sent before it, and a call whose history holds a thinking block after a changed prefix
 * (a message rewritten, moved or removed, other tools) is refused with the provider's 400, as the real API does. A test
 * that runs several turns on it fails when the server does not send the history as it was.
 */
export function thinkingConversationModel() {
  const answer = simulatedConversationModel();
  return new MockLanguageModelV4({
    provider: "fake",
    modelId: SIMULATED_CONVERSATION_MODEL,
    doStream: async (options) => {
      const prompt = options.prompt as unknown as readonly {
        readonly role: string;
        readonly content: string | readonly PromptPart[];
      }[];
      const tools = (options.tools ?? []).map((tool) => String(tool.name));
      for (const [at, message] of prompt.entries()) {
        if (typeof message.content === "string") continue;
        for (const [index, part] of message.content.entries()) {
          if (part.type !== "reasoning") continue;
          const before = [
            ...prompt.slice(0, at),
            { ...message, content: message.content.slice(0, index) },
          ];
          if (part.providerOptions?.anthropic?.signature !== prefixSignature(tools, before)) {
            // The provider's 400 (the SDK's call error is not available to the test tooling).
            throw Object.assign(
              new Error(`messages.${at}.content.${index}: ${THINKING_PREFIX_ERROR}`),
              { statusCode: 400, isRetryable: false },
            );
          }
        }
      }
      const signature = prefixSignature(tools, [...prompt, { role: "assistant", content: [] }]);
      const { stream } = await answer.doStream(options);
      const thinking = [
        { type: "reasoning-start", id: "r" },
        { type: "reasoning-delta", id: "r", delta: "" },
        { type: "reasoning-end", id: "r", providerMetadata: { anthropic: { signature } } },
      ] as const;
      const reader = stream.getReader();
      let started = false;
      return {
        stream: new ReadableStream({
          async pull(controller) {
            const { done, value } = await reader.read();
            if (done) return controller.close();
            controller.enqueue(value);
            if (!started && (value as { type: string }).type === "stream-start") {
              started = true;
              for (const part of thinking) controller.enqueue(part);
            }
          },
        }),
      };
    },
  });
}
