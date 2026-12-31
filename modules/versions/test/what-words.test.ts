import { bindMessages } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { versionsMessages } from "../src/messages.ts";
import type { DiffChange } from "../src/operations/specs.ts";
import { whatWords } from "../src/ui/app/changes.tsx";

const m = bindMessages(versionsMessages, "fr");

const change = (what: DiffChange["what"], kind: DiffChange["change"] = "modified") =>
  ({ change: kind, what }) as unknown as DiffChange;

describe("what a screen's change holds, in a few words (KO-708)", () => {
  it("counts a screen's features, as a feature's criteria", () => {
    expect(whatWords(m, change({ unit: "feature", changed: 1, of: 1, fields: [] }, "new"))).toBe(
      "1 fonctionnalité",
    );
    expect(whatWords(m, change({ unit: "feature", changed: 1, of: 2, fields: ["data"] }))).toBe(
      "1 fonctionnalité sur 2",
    );
    expect(whatWords(m, change({ unit: "criterion", changed: 2, of: 3, fields: [] }))).toBe(
      "2 critères sur 3",
    );
  });

  it("names the first of a screen's own fields that changed", () => {
    expect(whatWords(m, change({ unit: "feature", changed: 0, of: 2, fields: ["data"] }))).toBe(
      "Les données affichées",
    );
    expect(whatWords(m, change({ unit: "feature", changed: 0, of: 2, fields: ["purpose"] }))).toBe(
      "À quoi il sert",
    );
  });
});
