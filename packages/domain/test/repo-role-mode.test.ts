import { describe, expect, it } from "vitest";
import { REPO_MODES, REPO_ROLES } from "../src/index.ts";

describe("REPO_ROLES and REPO_MODES (CDC §4)", () => {
  it("REPO_ROLES contains the five roles, in order", () => {
    expect([...REPO_ROLES]).toEqual(["spec", "front", "back", "monorepo", "mobile"]);
  });

  it("REPO_MODES contains new and adopted, in order", () => {
    expect([...REPO_MODES]).toEqual(["new", "adopted"]);
  });

  it("both lists are frozen", () => {
    expect(Object.isFrozen(REPO_ROLES)).toBe(true);
    expect(Object.isFrozen(REPO_MODES)).toBe(true);
  });
});
