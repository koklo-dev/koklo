import { AI_USAGES } from "@koklo/domain";
import { describe, expect, it } from "vitest";
import { ANTHROPIC_DEFAULT_MODEL, launchCatalog } from "../src/index.ts";

describe("TK-95 D · catalog qualified at launch (A4)", () => {
  it("a single model: Anthropic Sonnet, for the four uses, not economical", () => {
    expect(launchCatalog().list()).toEqual([
      {
        provider: "anthropic",
        model: ANTHROPIC_DEFAULT_MODEL,
        usages: [...AI_USAGES],
        economy: false,
      },
    ]);
  });

  it("the returned catalog cannot be modified from outside", () => {
    const first = launchCatalog().list();
    expect(Object.isFrozen(first)).toBe(true);
    expect(launchCatalog().list()).toEqual(first);
  });
});
