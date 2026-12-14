import { describe, expect, it } from "vitest";
import { unescapeSearchKeys } from "./search.ts";

describe("unescapeSearchKeys", () => {
  it("reads keys whose ampersand stayed escaped as the plain keys", () => {
    expect(unescapeSearchKeys({ p: "1", "amp;w": "features", "amp;f": "features" })).toEqual({
      p: "1",
      w: "features",
      f: "features",
    });
  });

  it("keeps a plain key over its escaped copy, whatever their order", () => {
    expect(unescapeSearchKeys({ "amp;w": "sync", w: "features" })).toEqual({ w: "features" });
    expect(unescapeSearchKeys({ w: "features", "amp;w": "sync" })).toEqual({ w: "features" });
  });

  it("leaves a clean search as it is", () => {
    expect(unescapeSearchKeys({ p: "1", w: "features" })).toEqual({ p: "1", w: "features" });
  });
});
