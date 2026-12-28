import { describe, expect, it } from "vitest";
import { defaultCodecs } from "../src/codecs.ts";

const codecs = defaultCodecs();
const group = codecs.get("functional.group");
const feature = codecs.get("functional.feature");

const data = {
  id: "F-001",
  group: "rappels",
  title: "Rappel « la veille » : e-mail",
  summary: "Elle reçoit un e-mail.",
  description: "Deux lignes.\n\n## Pas un titre réservé\n---",
  criteria: [
    { id: "C1", text: "L’e-mail part à 18 h." },
    { id: "C2", text: "planned_for: rien" },
  ],
  addedIn: "0.1.0",
  source: { page: "besoin", version: 1 },
};
const PATH = "functional/rappels/F-001-rappel-la-veille-e-mail.md";

describe("the Functional spec's files (KO-403)", () => {
  it("writes one file per group and reads it back, its folder naming it", () => {
    const value = { id: "rappels", title: "Rappels", description: "Avant.", position: 2 };
    expect(group.pathOf("rappels", value)).toBe("functional/rappels/_group.md");
    const content = group.emit(value);
    expect(content).toBe(
      "---\nid: rappels\ntitle: Rappels\nposition: 2\n---\n# Rappels\n\nAvant.\n",
    );
    expect(group.parse("functional/rappels/_group.md", content)).toEqual({
      ok: true,
      key: "rappels",
      data: value,
    });
    expect(group.parse("functional/autre/_group.md", content)).toMatchObject({ key: "autre" });
  });

  it("writes one file per feature, criteria inside, with planned_for only when asked", () => {
    expect(feature.pathOf("F-001", data)).toBe(PATH);
    const content = feature.emit(data);
    expect(content).toContain("added_in: v0.1.0");
    expect(content).not.toContain("\nplanned_for:");
    expect(feature.parse(PATH, content)).toEqual({ ok: true, key: "F-001", data });
    const planned = feature.emit(data, "0.2.0");
    expect(planned).toContain("\nplanned_for: v0.2.0\n---\n");
    expect(feature.parse(PATH, planned)).toEqual({
      ok: true,
      key: "F-001",
      data,
      plannedFor: "0.2.0",
    });
  });

  it("keeps the next criterion number when the highest were removed", () => {
    const kept = { ...data, nextCriterion: 5 };
    const content = feature.emit(kept);
    expect(content).toContain("next_criterion: 5");
    expect(feature.parse(PATH, content)).toEqual({ ok: true, key: "F-001", data: kept });
  });

  it("keeps who proposed a feature and how a person reviewed it (KO-502)", () => {
    const reviewed = { ...data, proposedBy: "koklo" as const, reviewed: "modified" as const };
    const content = feature.emit(reviewed);
    expect(content).toContain("\nproposed_by: koklo\nreviewed: modified\n");
    expect(feature.parse(PATH, content)).toEqual({ ok: true, key: "F-001", data: reviewed });
    // A proposal kept before the field existed is read as it is.
    const kept = feature.emit({ ...data, proposedBy: "koklo" });
    expect(kept).not.toContain("reviewed");
    expect(feature.parse(PATH, kept)).toMatchObject({ ok: true, data: { proposedBy: "koklo" } });
    expect(feature.validate({ ...data, reviewed: "skimmed" }).ok).toBe(false);
  });

  it("keeps why Koklo proposed a feature, and reads an older one without it (KO-503)", () => {
    const why =
      "L’idée dit : « Un rendez-vous sur cinq n’est pas honoré. » Un acompte engage la cliente.";
    const proposed = {
      ...data,
      proposedBy: "koklo" as const,
      toReview: true as const,
      proposedWhy: why,
    };
    const content = feature.emit(proposed);
    expect(content).toContain("\nproposed_why: ");
    expect(feature.parse(PATH, content)).toEqual({ ok: true, key: "F-001", data: proposed });
    expect(feature.emit({ ...data, proposedBy: "koklo" })).not.toContain("proposed_why");
    // One line, and not a whole page.
    expect(feature.validate({ ...data, proposedWhy: "a\nb" }).ok).toBe(false);
    expect(feature.validate({ ...data, proposedWhy: "a".repeat(601) }).ok).toBe(false);
  });

  it("keeps the file's name when the title changes, and follows the group", () => {
    const moved = { ...data, title: "Autre titre", group: "agenda" };
    expect(feature.relocate?.(moved, PATH)).toBe(
      "functional/agenda/F-001-rappel-la-veille-e-mail.md",
    );
  });

  it("owns its own files only", () => {
    expect(codecs.forPath(PATH)?.kind).toBe("functional.feature");
    expect(codecs.forPath("functional/rappels/_group.md")?.kind).toBe("functional.group");
    expect(codecs.forPath("functional/rappels/notes.md")).toBeUndefined();
    expect(codecs.forPath("features/F-001-x.md")?.kind).toBe("feature");
  });

  it("refuses data and files that are no feature", () => {
    expect(feature.validate({ ...data, title: "" }).ok).toBe(false);
    expect(feature.validate({ ...data, criteria: [data.criteria[0], data.criteria[0]] }).ok).toBe(
      false,
    );
    expect(feature.parse(PATH, "no front matter").ok).toBe(false);
    expect(feature.parse(PATH, "---\n: [\n---\n").ok).toBe(false);
    expect(group.parse("functional/a/_group.md", "---\ntitle: A\n---\n").ok).toBe(false);
    expect(group.validate({}).ok).toBe(false);
  });
});
