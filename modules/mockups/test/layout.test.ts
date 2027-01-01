// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { layoutFaults, measureLayout, type TextBox } from "../src/ui/render/layout.ts";

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

const text = (path: string, lines: TextBox["lines"], clips: TextBox["clips"] = []): TextBox => ({
  path,
  key: null,
  text: path,
  lines,
  clips,
});

describe("the measured check: texts cut or overlapping (KO-803)", () => {
  it("finds a text that overflows the box that clips it, and one that leaves the page", () => {
    const faults = layoutFaults(
      [
        text("body > h1", [box(28, 60, 420, 40)], [box(28, 60, 334, 40)]),
        text("body > p", [box(300, 120, 120, 20)]),
        text("body > span", [box(28, 160, 200, 20)], [box(20, 150, 240, 40)]),
      ],
      { width: 390 },
    );
    expect(faults).toEqual([
      { kind: "cut", path: "body > h1", key: null, text: "body > h1" },
      { kind: "cut", path: "body > p", key: null, text: "body > p" },
    ]);
  });

  it("finds two texts drawn over each other, not a text inside its own element", () => {
    const faults = layoutFaults(
      [
        text("body > div:nth-child(1)", [box(28, 100, 200, 24)]),
        text("body > div:nth-child(2)", [box(150, 110, 200, 24)]),
        text("body > div:nth-child(2) > b", [box(160, 110, 40, 24)]),
        // Touching the line above by a pixel: not an overlap.
        text("body > div:nth-child(3)", [box(28, 133, 200, 24)]),
      ],
      { width: 390 },
    );
    expect(faults.map((fault) => [fault.kind, fault.path, fault.other?.path])).toEqual([
      ["overlap", "body > div:nth-child(1)", "body > div:nth-child(2)"],
      ["overlap", "body > div:nth-child(1)", "body > div:nth-child(2) > b"],
    ]);
  });

  it("forgives a pixel of rounding and a descender touching the next line", () => {
    expect(
      layoutFaults(
        [
          text("body > h1", [box(28, 60, 335, 40)], [box(28, 60, 334, 40)]),
          text("body > p", [box(28, 98, 200, 20)]),
        ],
        { width: 390 },
      ),
    ).toEqual([]);
  });

  it("reads a laid-out document and names a fault by the selector that finds its element", () => {
    document.body.innerHTML =
      '<main><h1 data-k="title" style="overflow: hidden">Vos coordonnées</h1><p>Mar. 10</p></main>';
    // jsdom lays nothing out: the title's text is wider than its box, as a long word on a phone.
    const rects = new Map<string, DOMRect>([
      ["Vos coordonnées", new DOMRect(28, 60, 420, 40)],
      ["Mar. 10", new DOMRect(28, 110, 80, 20)],
    ]);
    const createRange = document.createRange;
    document.createRange = () => {
      let node: Node | null = null;
      return {
        selectNodeContents: (target: Node) => {
          node = target;
        },
        getClientRects: () => [rects.get(node?.textContent ?? "")].filter(Boolean),
      } as unknown as Range;
    };
    const title = document.querySelector("h1") as HTMLElement;
    title.getBoundingClientRect = () => new DOMRect(28, 60, 334, 40);
    const faults = measureLayout(document, { width: 390 });
    document.createRange = createRange;
    document.body.innerHTML = "";
    expect(faults).toEqual([
      { kind: "cut", selector: '[data-k="title"]', key: "title", text: "Vos coordonnées" },
    ]);
  });
});
