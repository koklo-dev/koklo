import { describe, expect, it } from "vitest";
import { deliverableKinds, type FramingDeliverable, framingOf } from "../koklo.module.ts";

const facts = (
  stored: Record<string, string> = {},
  started: FramingDeliverable[] = [],
  versionState = "framing",
) => ({
  stored: Object.entries(stored).map(([deliverable, state]) => ({ deliverable, state })),
  started: new Set(started),
  versionState,
});
const states = (result: ReturnType<typeof framingOf>) =>
  Object.fromEntries(result.deliverables.map((line) => [line.id, line.state]));
const suggested = (result: ReturnType<typeof framingOf>) =>
  result.deliverables.filter((line) => line.suggested).map((line) => line.id);

describe("the deliverables of a version (KO-402)", () => {
  it("are eight, all to start on a new project, Koklo suggesting the Functional spec", () => {
    const result = framingOf(facts());
    expect(result.deliverables.map((line) => line.id)).toEqual([
      "functional",
      "data",
      "architecture",
      "technical",
      "security",
      "design",
      "quality",
      "versions",
    ]);
    expect(new Set(result.deliverables.map((line) => line.state))).toEqual(new Set(["todo"]));
    expect(suggested(result)).toEqual(["functional"]);
    expect(result).toMatchObject({ frozen: 0, total: 7, submittable: false });
  });

  it("is in progress once it holds an element, and then Koklo suggests nothing", () => {
    const result = framingOf(facts({}, ["functional"]));
    expect(states(result).functional).toBe("in_progress");
    expect(suggested(result)).toEqual([]);
  });

  it("suggests the next deliverable an app writes once the Functional spec is started (KO-1302)", () => {
    const available: FramingDeliverable[] = ["functional", "data", "technical"];
    expect(suggested(framingOf({ ...facts(), available }))).toEqual(["functional"]);
    expect(suggested(framingOf({ ...facts({}, ["functional"]), available }))).toEqual(["data"]);
    expect(
      suggested(framingOf({ ...facts({ data: "dismissed" }, ["functional"]), available })),
    ).toEqual(["technical"]);
    expect(
      suggested(framingOf({ ...facts({}, ["functional", "data", "technical"]), available })),
    ).toEqual([]);
  });

  it("says frozen and set aside, which the count leaves out (boards FinCadrageDossierFin, FinCadrageBureau)", () => {
    const frozen = Object.fromEntries(
      ["functional", "data", "technical", "security", "design", "quality"].map((id) => [
        id,
        "frozen",
      ]),
    );
    const result = framingOf(facts({ ...frozen, architecture: "dismissed" }, ["functional"]));
    expect(states(result)).toMatchObject({ functional: "frozen", architecture: "dismissed" });
    expect(result).toMatchObject({ frozen: 6, total: 6, submittable: true });
  });

  it("is ready to submit only before the client was given the version", () => {
    for (const [state, submittable] of [
      ["ideas", true],
      ["changes_requested", true],
      ["with_client", false],
      ["validated", false],
    ] as const) {
      expect(framingOf(facts({ functional: "frozen" }, [], state)).submittable).toBe(submittable);
    }
  });
});

describe("what makes the Functional spec in progress (KO-403)", () => {
  it("is the v0.1.0 feature while functional is off, the new groups and features while it is on", () => {
    expect(deliverableKinds(false).functional).toEqual(["feature"]);
    expect(deliverableKinds(true).functional).toEqual(["functional.group", "functional.feature"]);
  });
});
