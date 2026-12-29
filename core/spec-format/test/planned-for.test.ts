import { describe, expect, it } from "vitest";
import { emitVersionContentYaml } from "../src/emit/version-content.ts";
import { emitVersionsYaml } from "../src/emit/versions.ts";
import { parseVersionContentYaml } from "../src/parse/version-content.ts";
import { parseVersionsYaml } from "../src/parse/versions.ts";
import { splitPlannedFor, withPlannedFor } from "../src/planned-for.ts";

const markdown = "---\nid: F-001\n---\n\nplanned_for: v9.9.9 is only text here.\n";
const yaml = "version: 1\npages:\n  - contenu: |\n      planned_for: in a text\n";

describe("planned_for (spec_version 3, KO-401)", () => {
  it.each([
    ["a Markdown file", markdown],
    ["a YAML file", yaml],
  ])("is added to %s and taken back, leaving the file as it was", (_, content) => {
    for (const plannedFor of ["0.2.0", null]) {
      const written = withPlannedFor(content, plannedFor);
      expect(splitPlannedFor(written)).toEqual({ content, plannedFor, invalid: false });
    }
  });

  it("writes it last in the front matter, with a v, and empty for Later", () => {
    expect(withPlannedFor(markdown, "0.2.0")).toContain("id: F-001\nplanned_for: v0.2.0\n---\n");
    expect(withPlannedFor(markdown, null)).toContain("id: F-001\nplanned_for:\n---\n");
  });

  it("says nothing for a file without it, and flags a value that is no version", () => {
    expect(splitPlannedFor(markdown)).toEqual({
      content: markdown,
      plannedFor: undefined,
      invalid: false,
    });
    expect(splitPlannedFor("---\nplanned_for: soon\n---\n").invalid).toBe(true);
    expect(splitPlannedFor("a: 1\nplanned_for: [1]\n").invalid).toBe(true);
    expect(splitPlannedFor("---\r\nid: F-001\r\nplanned_for: 0.3.0\r\n---\r\n").plannedFor).toBe(
      "0.3.0",
    );
  });
});

describe("versions.yaml (KO-401)", () => {
  const file = {
    versions: [
      { number: "0.1.0", title: "", goal: "", state: "framing" as const },
      { number: "0.2.0", title: "Réserver", goal: "Payer en ligne.", state: "ideas" as const },
    ],
  };

  it("lists the versions and reads back unchanged", () => {
    const content = emitVersionsYaml(file);
    expect(content).toContain("- number: v0.1.0\n");
    expect(parseVersionsYaml("versions.yaml", content)).toEqual({ ok: true, value: file });
  });

  it("says when a version was signed and its tag once set (KO-606)", () => {
    const signed = {
      versions: [
        {
          number: "0.1.0",
          title: "",
          goal: "",
          state: "validated" as const,
          signedAt: "2027-02-09T10:00:00.000Z",
          tag: "spec-v0.1.0",
        },
      ],
    };
    const content = emitVersionsYaml(signed);
    expect(content).toContain("signed_at: 2027-02-09T10:00:00.000Z\n    tag: spec-v0.1.0\n");
    expect(parseVersionsYaml("versions.yaml", content)).toEqual({ ok: true, value: signed });
  });

  it("refuses a file that is no list of versions", () => {
    expect(parseVersionsYaml("versions.yaml", "versions: none\n").ok).toBe(false);
    expect(parseVersionsYaml("versions.yaml", "versions:\n  - number: two\n").ok).toBe(false);
  });
});

describe("versions/vX.Y.Z/content.yaml (KO-606)", () => {
  const fingerprint = "a".repeat(64);
  const file = {
    version: "0.1.0",
    fingerprint,
    signedBy: "Marie Lefèvre",
    signedAt: "2027-02-09T10:00:00.000Z",
    elements: [{ kind: "functional.feature", id: "F-001", fingerprint: "b".repeat(64) }],
  };

  it("lists what the client signed and reads back unchanged", () => {
    const content = emitVersionContentYaml(file);
    expect(content).toContain("version: v0.1.0\n");
    expect(content).toContain("signed_by: Marie Lefèvre\n");
    expect(content).toContain("  - kind: functional.feature\n    id: F-001\n");
    expect(parseVersionContentYaml("versions/v0.1.0/content.yaml", content)).toEqual({
      ok: true,
      value: file,
    });
  });

  it("refuses a file that is no version's content", () => {
    expect(parseVersionContentYaml("c.yaml", "- 1\n").ok).toBe(false);
    expect(parseVersionContentYaml("c.yaml", "version: v0.1.0\nfingerprint: short\n").ok).toBe(
      false,
    );
  });
});
