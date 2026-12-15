import { LLM_PROVIDER_IDS, type LlmProviderId } from "@koklo/domain";
import { describe, expect, it } from "vitest";
import { providerFor, requestFor, scripted } from "./support/sdk-bench.ts";
import { cutResponse, FORMAT_OF, SERVED, USAGE } from "./support/sdk-bodies.ts";

const each = LLM_PROVIDER_IDS.map((id) => [id] as [LlmProviderId]);

/**
 * TK-115b (B844): a response cut by the token cap is neither an invalid output nor a failure: it says
 * "max-tokens", without output, with the usage to count.
 */
describe.each(each)("SDK adapter %s: truncated response", (id) => {
  it.each([
    ["texte JSON coupé", '{"proposals":[{"kind":"sta'],
    ["texte vide", ""],
  ])('stop "length" (%s): max-tokens response without output, usage returned', async (_n, text) => {
    const t = scripted(() => cutResponse(FORMAT_OF[id], text));
    const request = requestFor(id, { output: { kind: "json", schema: { type: "object" } } });
    const response = await providerFor(id, t.fetch).complete(request);
    expect(response).toMatchObject({
      provider: id,
      model: id === "google" ? "modele-demande-1" : SERVED,
      stop: "max-tokens",
      usage: { inputTokens: USAGE.input, outputTokens: USAGE.output },
    });
    expect(response.output as unknown).toBeUndefined();
    expect(t.calls).toHaveLength(1);
  });

  it('cut text output: the partial text is returned with "max-tokens"', async () => {
    const t = scripted(() => cutResponse(FORMAT_OF[id], "début"));
    const response = await providerFor(id, t.fetch).complete(requestFor(id));
    expect(response).toMatchObject({ stop: "max-tokens", output: "début" });
  });
});
