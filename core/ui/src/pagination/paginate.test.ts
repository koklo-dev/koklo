import { describe, expect, it } from "vitest";
import { type PageItem, pageItems, paginate } from "./paginate.ts";

const show = (items: PageItem[]) =>
  items.map((item) => (item.kind === "gap" ? "…" : item.page)).join(" ");

describe("paginate", () => {
  it("cuts 24 rows into three pages of 10 (KO-009 acceptance)", () => {
    const first = paginate(24, 1);
    expect(first).toMatchObject({
      from: 1,
      to: 10,
      total: 24,
      pageCount: 3,
      hasPrevious: false,
      hasNext: true,
    });
    expect(show(first.items)).toBe("1 2 3");
    expect(paginate(24, 2)).toMatchObject({ from: 11, to: 20 });
    expect(paginate(24, 3)).toMatchObject({ from: 21, to: 24, hasNext: false });
  });

  it("clamps the page and survives an empty list", () => {
    expect(paginate(24, 9).page).toBe(3);
    expect(paginate(24, 0).page).toBe(1);
    expect(paginate(24, Number.NaN).page).toBe(1);
    expect(paginate(0, 1)).toMatchObject({ from: 0, to: 0, pageCount: 1, hasNext: false });
  });

  it("honours 25 or 50 rows per page", () => {
    expect(paginate(214, 2, 25)).toMatchObject({ from: 26, to: 50, pageCount: 9 });
    expect(paginate(214, 1, 0).pageCount).toBe(214);
  });
});

describe("pageItems", () => {
  it("shows every page up to seven", () => {
    expect(show(pageItems(4, 7))).toBe("1 2 3 4 5 6 7");
  });

  it("never shows more than seven entries, gaps included", () => {
    for (let page = 1; page <= 22; page++) {
      const items = pageItems(page, 22);
      expect(items.length).toBe(7);
      expect(items[0]).toEqual({ kind: "page", page: 1 });
      expect(items.at(-1)).toEqual({ kind: "page", page: 22 });
      expect(items).toContainEqual({ kind: "page", page });
    }
  });

  it("matches the FinRegles example (31–40 sur 214, page 4)", () => {
    expect(show(pageItems(4, 22))).toBe("1 … 3 4 5 … 22");
    expect(show(pageItems(1, 22))).toBe("1 2 3 4 5 … 22");
    expect(show(pageItems(22, 22))).toBe("1 … 18 19 20 21 22");
  });
});
