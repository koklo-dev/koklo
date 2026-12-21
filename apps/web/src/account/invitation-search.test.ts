import { describe, expect, it } from "vitest";
import { invitationSearch } from "./invitation-search.ts";

describe("the query of an invitation's page", () => {
  it("reads ?go=1, which the router hands over as a number, as the text 1", () => {
    expect(invitationSearch.parse({ go: 1 })).toEqual({ go: "1", error: undefined });
  });

  it("keeps the text values and the absent ones", () => {
    expect(invitationSearch.parse({ go: "1", error: "link" })).toEqual({ go: "1", error: "link" });
    expect(invitationSearch.parse({})).toEqual({ go: undefined, error: undefined });
  });

  it("drops what it cannot read instead of failing the page", () => {
    expect(invitationSearch.parse({ go: { a: 1 }, error: [1] })).toEqual({
      go: undefined,
      error: undefined,
    });
  });
});
