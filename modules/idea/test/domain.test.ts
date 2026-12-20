import { describe, expect, it } from "vitest";
import { IDEA_PAGE_IDS, isIdeaPageId, pagesOf, routeOfPage } from "../src/domain/pages.ts";

describe("idea domain: pages", () => {
  it("starts every project with the same five pages, the need first and alone required", () => {
    const pages = pagesOf(new Map());
    expect(pages.map((page) => page.id)).toEqual([...IDEA_PAGE_IDS]);
    expect(pages.filter((page) => page.required).map((page) => page.id)).toEqual(["besoin"]);
    expect(pages.every((page) => page.status === "empty" && page.version === null)).toBe(true);
  });

  it("merges what the spec holds and ignores pages that are not in the list", () => {
    const pages = pagesOf(
      new Map([
        ["besoin", { status: "draft" as const, contentMd: "Un texte", version: 3 }],
        ["vision", { status: "draft" as const, contentMd: "Autre", version: 1 }],
      ]),
    );
    expect(pages[0]).toMatchObject({
      id: "besoin",
      status: "draft",
      contentMd: "Un texte",
      version: 3,
    });
    expect(pages).toHaveLength(5);
  });

  it("knows its page ids and their routes", () => {
    expect(isIdeaPageId("pour-qui")).toBe(true);
    expect(isIdeaPageId("vision")).toBe(false);
    expect(routeOfPage("besoin")).toBe("/");
    expect(routeOfPage("pour-qui")).toBe("/pour-qui");
  });
});
