import { describe, expect, it } from "vitest";
import { invitationSearch, returnedFailure } from "./invitation-search.ts";

describe("the query of an invitation's page", () => {
  it("reads ?go=1, which the router hands over as a number, as the text 1", () => {
    expect(invitationSearch.parse({ go: 1 })).toEqual({
      go: "1",
      from: undefined,
      error: undefined,
    });
  });

  it("keeps the text values and the absent ones", () => {
    expect(invitationSearch.parse({ go: "1", error: "x" })).toEqual({
      go: "1",
      from: undefined,
      error: "x",
    });
    expect(invitationSearch.parse({})).toEqual({
      go: undefined,
      from: undefined,
      error: undefined,
    });
  });

  it("drops what it cannot read instead of failing the page", () => {
    expect(invitationSearch.parse({ go: { a: 1 }, error: [1] })).toEqual({
      go: undefined,
      from: undefined,
      error: undefined,
    });
  });
});

describe("what failed on the way back", () => {
  it("is the sign-in link when we marked it, whatever code Better Auth adds (an expired link says INVALID_TOKEN)", () => {
    expect(returnedFailure({ from: "link", error: "INVALID_TOKEN" })).toBe("link");
    expect(returnedFailure({ from: "link", error: "EXPIRED_TOKEN" })).toBe("link");
    expect(returnedFailure({ from: "link" })).toBe("link");
  });

  it("is GitHub when there is an error and no mark, and nothing otherwise", () => {
    expect(returnedFailure({ error: "access_denied" })).toBe("github");
    expect(returnedFailure({})).toBeUndefined();
  });
});
