import { describe, expect, it } from "vitest";
import { emitIdeaVersion, type IdeaVersion, parseIdeaVersionYaml } from "../src/index.ts";

const version: IdeaVersion = {
  number: 1,
  publishedAt: "2026-02-02T10:15:00.000Z",
  pages: [
    { id: "besoin", version: 3, contentMd: "Le salon veut des réservations.\n\n- un\n- deux\n" },
    { id: "pour-qui", version: 1, contentMd: "  indented: yes\nline two  " },
  ],
};

describe("idea version file", () => {
  it("reads back what it wrote, text included", () => {
    const parsed = parseIdeaVersionYaml("idea/versions/1.yaml", emitIdeaVersion(version));
    expect(parsed).toEqual({ ok: true, value: version });
  });

  it("refuses a file that is not a version, without throwing", () => {
    for (const content of ["- a\n- b\n", "version: 0\n", "version: 1\npublee: x\n", ": : :"]) {
      expect(parseIdeaVersionYaml("idea/versions/1.yaml", content).ok).toBe(false);
    }
  });

  it("refuses a NUL character when writing", () => {
    expect(() =>
      emitIdeaVersion({ ...version, pages: [{ id: "besoin", version: 1, contentMd: "a\0b" }] }),
    ).toThrow();
  });
});
