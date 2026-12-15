import { describe, expect, it } from "vitest";
import { WEBHOOK_EVENTS } from "../src/index.ts";

describe("CA7 WEBHOOK_EVENTS", () => {
  it("contains exactly the 8 events of §8.1, in order", () => {
    expect([...WEBHOOK_EVENTS]).toEqual([
      "installation",
      "push",
      "pull_request",
      "pull_request_review",
      "check_suite",
      "check_run",
      "workflow_run",
      "deployment_status",
    ]);
  });
  it("is frozen", () => {
    expect(Object.isFrozen(WEBHOOK_EVENTS)).toBe(true);
  });
});
