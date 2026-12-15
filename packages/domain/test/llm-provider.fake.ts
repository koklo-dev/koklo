import { type LlmProvider, type LlmRequest, type LlmResponse, unvalidated } from "../src/index.ts";

/**
 * Minimal fake: its compilation proves the shape of the port (`id` property, `complete` method).
 * The real deterministic fake (`FakeLlm`) is delivered by TK-50c.
 */
export const minimalProvider: LlmProvider = {
  id: "fake",
  stream: async function* () {},
  complete: async (request: LlmRequest): Promise<LlmResponse> => ({
    output: unvalidated(request.output.kind === "text" ? "ok" : { ok: true }),
    stop: "end",
    usage: { inputTokens: 1, outputTokens: 1 },
    provider: "fake",
    model: request.model,
  }),
};
