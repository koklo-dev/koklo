import { describe, expect, it } from "vitest";
import { readAddress } from "../src/ui/app/address.ts";

describe("the list's address (KO-404)", () => {
  it("keeps a version or all, and a page", () => {
    expect(readAddress("/group/a?for=0.2.0&page=2")).toEqual({ version: "0.2.0", page: 2 });
    expect(readAddress("/?for=v0.2.0")).toEqual({ version: "0.2.0", page: 1 });
    expect(readAddress("/?for=all").version).toBe("all");
  });

  it("ignores anything else", () => {
    for (const query of ["", "?for=", "?for=next&page=x", "?for=current&page=1e999", "?page=-3"]) {
      expect(readAddress(`/${query}`)).toEqual({ version: undefined, page: 1 });
    }
  });
});
