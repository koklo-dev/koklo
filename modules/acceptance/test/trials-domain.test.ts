import { describe, expect, it } from "vitest";
import { answerOf, clientGroupState, clientTrialState, isPlayed } from "../src/domain/trials.ts";

describe("her trials' states (KO-1005)", () => {
  it("reads a trial in her words: a change request's trial works, its idea sent", () => {
    expect(clientTrialState("to_do", null)).toBe("to_do");
    expect(clientTrialState("works", null)).toBe("works");
    expect(clientTrialState("returned", { class: "to_classify", closed: false })).toBe("returned");
    expect(clientTrialState("returned", { class: "change", closed: false })).toBe("idea_sent");
    expect(clientTrialState("works", { class: "change", closed: false })).toBe("idea_sent");
    expect(clientTrialState("to_replay", { class: "blocking", closed: true })).toBe("to_replay");
    expect(clientTrialState("unknown", null)).toBe("to_do");
  });

  it("counts a trial played once it works, her idea or her return left", () => {
    expect(
      ["to_do", "works", "idea_sent", "returned", "to_replay"].map((state) =>
        isPlayed(state as never),
      ),
    ).toEqual([false, true, true, true, false]);
  });

  it("says a group is done, waits on a return, or has trials to do", () => {
    expect(clientGroupState(["works", "idea_sent"])).toBe("done");
    expect(clientGroupState(["works", "returned"])).toBe("returned");
    expect(clientGroupState(["works", "to_replay"])).toBe("to_do");
    expect(clientGroupState([])).toBe("to_do");
  });

  it("answers her return by its class, and once its defect is fixed (KO-1006)", () => {
    expect(answerOf("returned", { class: "to_classify", closed: false })).toBe("looking");
    expect(answerOf("returned", { class: "blocking", closed: false })).toBe("fixing");
    expect(answerOf("returned", { class: "minor", closed: true })).toBe("fixed");
    expect(answerOf("to_replay", { class: "blocking", closed: false })).toBe("fixed");
    expect(answerOf("returned", { class: "change", closed: false })).toBe("next_version");
  });
});
