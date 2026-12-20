import { describe, expect, it } from "vitest";
import {
  emitIdeaPage,
  type IdeaPageFile,
  ideaPageFileOf,
  parseIdeaPageMarkdown,
} from "../src/index.ts";

const page: IdeaPageFile = {
  slug: "besoin",
  title: "Le besoin: réserver en ligne",
  status: "draft",
  required: true,
  origin: "user",
  updatedAt: "2026-11-05T09:30:00.000Z",
  contributors: ["Awa"],
  contentMd: "Le salon veut des réservations.\n\n- un\n- deux\n",
};

describe("parseIdeaPageMarkdown", () => {
  it("reads back what emitIdeaPage wrote", () => {
    const parsed = parseIdeaPageMarkdown("idea/besoin.md", emitIdeaPage(page));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value).toMatchObject({
      id: "besoin",
      title: page.title,
      status: "draft",
      required: true,
      origin: "user",
      updatedAt: "2026-11-05",
      contributors: ["Awa"],
    });
    expect(emitIdeaPage(ideaPageFileOf(parsed.value))).toBe(
      emitIdeaPage({ ...page, updatedAt: "2026-11-05" }),
    );
  });

  it("reads an empty page", () => {
    const parsed = parseIdeaPageMarkdown(
      "idea/besoin.md",
      emitIdeaPage({ ...page, status: "empty", contentMd: "" }),
    );
    expect(parsed.ok && parsed.value.contentMd).toBe("");
  });

  it("refuses a file with no front matter and one with an unknown status", () => {
    expect(parseIdeaPageMarkdown("idea/besoin.md", "# Titre\n").ok).toBe(false);
    const bad = emitIdeaPage(page).replace("brouillon", "inconnu");
    expect(parseIdeaPageMarkdown("idea/besoin.md", bad).ok).toBe(false);
  });
});
