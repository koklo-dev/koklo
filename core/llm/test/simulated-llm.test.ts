import { InvalidLlmRequestError, type LlmRequest, type LlmStreamEvent } from "@koklo/domain";
import { describe, expect, it } from "vitest";
import { llmModeOf } from "../src/index.ts";
import { RECORDED_ANSWERS, SIMULATED_MODEL, SimulatedLlm } from "../src/testing/index.ts";
import { makeRequest } from "./support/harness.ts";

const request = (purpose: string, kind: "text" | "json" = "text"): LlmRequest =>
  makeRequest({
    trace: { purpose, correlationId: "seed-0001" },
    output: kind === "json" ? { kind: "json", schema: { type: "object" } } : { kind: "text" },
  });

describe("KOKLO_LLM", () => {
  it("defaults to the providers", () => {
    expect(llmModeOf({})).toBe("providers");
    expect(llmModeOf({ KOKLO_LLM: " " })).toBe("providers");
    expect(llmModeOf({ KOKLO_LLM: "providers", APP_ENV: "production" })).toBe("providers");
  });

  it("selects the simulated AI in development and tests", () => {
    expect(llmModeOf({ KOKLO_LLM: "fake" })).toBe("fake");
    expect(llmModeOf({ KOKLO_LLM: "fake", APP_ENV: "test" })).toBe("fake");
  });

  it("refuses the simulated AI in production and an unknown value", () => {
    expect(() => llmModeOf({ KOKLO_LLM: "fake", APP_ENV: "production" })).toThrow(
      "only allowed in development",
    );
    expect(() => llmModeOf({ KOKLO_LLM: "fake", NODE_ENV: "production" })).toThrow(
      "only allowed in development",
    );
    expect(() => llmModeOf({ KOKLO_LLM: "openai" })).toThrow("fake or providers");
  });
});

describe("simulated AI (recorded answers)", () => {
  it("answers the text recorded for the purpose", async () => {
    const response = await new SimulatedLlm().complete(request("idea_space"));
    expect(response.output).toBe(RECORDED_ANSWERS.idea_space.text);
    expect(response).toMatchObject({ provider: "fake", model: SIMULATED_MODEL, stop: "end" });
  });

  it("answers the JSON recorded for a JSON request, kebab-case purposes included", async () => {
    const response = await new SimulatedLlm().complete(request("ticket-breakdown", "json"));
    expect(response.output).toEqual(RECORDED_ANSWERS.ticket_breakdown.json);
  });

  it("answers a neutral text for an unknown purpose, and modules can add answers", async () => {
    const simulated = new SimulatedLlm({ idea_published: { text: "Idée publiée." } });
    expect(String((await simulated.complete(request("nobody"))).output)).toContain("simulée");
    expect((await simulated.complete(request("nobody", "json"))).output).toEqual({});
    expect((await simulated.complete(request("idea-published"))).output).toBe("Idée publiée.");
    expect((await simulated.complete(request("idea-published", "json"))).output).toEqual({});
  });

  it("streams the recorded text", async () => {
    const events: LlmStreamEvent[] = [];
    for await (const event of new SimulatedLlm().stream(request("baseline_summary"))) {
      events.push(event);
    }
    const text = events.flatMap((event) => (event.type === "text" ? [event.text] : [])).join("");
    expect(text).toBe(RECORDED_ANSWERS.baseline_summary.text);
    expect(events.at(-1)).toMatchObject({ type: "end", model: SIMULATED_MODEL });
  });

  it("refuses a malformed request with the port's typed error", async () => {
    await expect(new SimulatedLlm().complete({} as LlmRequest)).rejects.toBeInstanceOf(
      InvalidLlmRequestError,
    );
  });
});
