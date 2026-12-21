import { describe, expect, it } from "vitest";
import ideaAttention from "../src/ui/client/attention.ts";

/** The idea's line in her waiting card (KO-307): what the desktop shows of `idea.comments`, in her words. */
describe("the idea's line in her waiting card", () => {
  const comment = (over: Record<string, unknown>) => ({
    id: "c1",
    parentId: null,
    page: "pour-qui",
    status: "open",
    side: "client",
    author: "Marie Lefèvre",
    createdAt: "2026-02-03T11:40:00.000Z",
    ...over,
  });
  const answer = (over: Record<string, unknown> = {}) =>
    comment({
      id: "c2",
      parentId: "c1",
      side: "team",
      status: "answered",
      author: "Awa Diallo",
      createdAt: "2026-02-03T14:00:00.000Z",
      ...over,
    });
  const of = (comments: unknown[], locale = "fr") => ideaAttention({ comments }, locale);

  it("says nothing while the team has not answered, or when nothing was commented", () => {
    expect(of([])).toEqual([]);
    expect(ideaAttention(null, "fr")).toEqual([]);
    // Her comment waits for the team, not for her.
    expect(of([comment({})])).toEqual([]);
  });

  it("asks her to read the page the team answered, naming who answered and opening that page", () => {
    expect(of([comment({ status: "answered" }), answer()])).toEqual([
      {
        id: "idea-review",
        path: "/pour-qui",
        title: "Relire votre idée avec Awa",
        detail: "Votre projet › 1 page attend votre avis",
        icon: "menu_book",
        action: "Relire",
      },
    ]);
  });

  it("speaks English too", () => {
    expect(of([comment({ status: "answered" }), answer()], "en")).toMatchObject([
      { title: "Read your idea with Awa", action: "Read" },
    ]);
  });

  it("counts the pages, opens the oldest, and reads without a name when the answer has none", () => {
    const items = of([
      comment({
        id: "c3",
        page: "besoin",
        status: "answered",
        createdAt: "2026-02-03T09:00:00.000Z",
      }),
      answer({ id: "c4", parentId: "c3", author: null }),
      comment({ status: "answered" }),
      answer(),
    ]);
    expect(items).toMatchObject([
      {
        path: "/",
        title: "Relire votre idée",
        detail: "Votre projet › 2 pages attendent votre avis",
      },
    ]);
  });

  it("goes back to nothing when she writes again in the thread", () => {
    expect(of([comment({ status: "open" }), answer({ status: "open" })])).toEqual([]);
  });
});
