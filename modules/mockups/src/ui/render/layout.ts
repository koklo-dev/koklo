/**
 * The measured part of Koklo's check (KO-803): whether a text of the mockup is cut or overlaps another, on each
 * support. Only a browser lays a page out, so the canvas measures it in a hidden copy of the document
 * (`layout-probe.tsx`) and this file reads that copy: `textBoxesOf` collects, from the laid-out document, each element
 * that writes a text, the boxes of its text and the boxes that clip it; `layoutFaults`, pure, finds the texts cut (by
 * their own box, a box that clips them, or the screen's edges) and the texts that overlap another.
 */

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface TextBox {
  /** The selector that finds the element again in the document: its `data-k`, else its path from the body. */
  readonly path: string;
  /** Its `data-k`, or null. */
  readonly key: string | null;
  /** The start of its text, for the card to name it. */
  readonly text: string;
  /** The boxes of its own text (one per line). */
  readonly lines: readonly Box[];
  /** The boxes of it and its ancestors whose overflow is not visible: its text must stay inside each. */
  readonly clips: readonly Box[];
}

export interface LayoutFault {
  readonly kind: "cut" | "overlap";
  readonly path: string;
  readonly key: string | null;
  readonly text: string;
  /** The text it overlaps, for an overlap. */
  readonly other?: { readonly path: string; readonly key: string | null; readonly text: string };
}

/** What a measure forgives, in CSS pixels: subpixel rounding, a glyph's overhang. */
const SLACK = 1.5;
/** How much two texts must cover each other, each way, to overlap (a descender touching the next line does not). */
const OVERLAP = 3;

const inside = (line: Box, clip: Box) =>
  line.x >= clip.x - SLACK &&
  line.y >= clip.y - SLACK &&
  line.x + line.width <= clip.x + clip.width + SLACK &&
  line.y + line.height <= clip.y + clip.height + SLACK;

const overlapOf = (a: Box, b: Box) => ({
  x: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
  y: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
});

/** Whether one element holds the other (their paths from the body, or a key's element holding a path under it). */
const related = (a: TextBox, b: TextBox) =>
  a.path === b.path || b.path.startsWith(`${a.path} > `) || a.path.startsWith(`${b.path} > `);

/**
 * The texts cut or overlapping, in the document's order. A text is cut when a line of it leaves a box that clips it
 * (its own, with `overflow: hidden` or an ellipsis, or an ancestor's) or the page's width; two texts overlap when lines
 * of theirs cover each other, neither element holding the other.
 */
export function layoutFaults(
  boxes: readonly TextBox[],
  page: { readonly width: number },
): LayoutFault[] {
  const faults: LayoutFault[] = [];
  const screen: Box = {
    x: 0,
    y: Number.NEGATIVE_INFINITY,
    width: page.width,
    height: Number.POSITIVE_INFINITY,
  };
  for (const box of boxes) {
    const cut = box.lines.some(
      (line) =>
        line.x < screen.x - SLACK ||
        line.x + line.width > screen.width + SLACK ||
        box.clips.some((clip) => !inside(line, clip)),
    );
    if (cut) faults.push({ kind: "cut", path: box.path, key: box.key, text: box.text });
  }
  for (let one = 0; one < boxes.length; one += 1) {
    const a = boxes[one] as TextBox;
    for (let two = one + 1; two < boxes.length; two += 1) {
      const b = boxes[two] as TextBox;
      if (related(a, b)) continue;
      const covers = a.lines.some((line) =>
        b.lines.some((other) => {
          const gap = overlapOf(line, other);
          return gap.x > OVERLAP && gap.y > OVERLAP;
        }),
      );
      if (covers) {
        faults.push({
          kind: "overlap",
          path: a.path,
          key: a.key,
          text: a.text,
          other: { path: b.path, key: b.key, text: b.text },
        });
      }
    }
  }
  return faults;
}

const SKIPPED = new Set([
  "SCRIPT",
  "STYLE",
  "TITLE",
  "HEAD",
  "OPTION",
  "OPTGROUP",
  "TEXTAREA",
  "SELECT",
]);

/** The selector that finds an element again: its `data-k`, else its path from the body (`body > main:nth-child(1)`). */
export function pathOf(element: Element): string {
  const key = element.getAttribute("data-k");
  if (key) return `[data-k="${key.replace(/["\\]/g, "\\$&")}"]`;
  const steps: string[] = [];
  let current: Element | null = element;
  while (current && current.tagName !== "HTML") {
    const parent: Element | null = current.parentElement;
    if (!parent || current.tagName === "BODY") {
      steps.unshift(current.tagName.toLowerCase());
      break;
    }
    steps.unshift(
      `${current.tagName.toLowerCase()}:nth-child(${Array.from(parent.children).indexOf(current) + 1})`,
    );
    current = parent;
  }
  return steps.join(" > ");
}

const boxOf = (rect: DOMRect | DOMRectReadOnly): Box => ({
  x: rect.left,
  y: rect.top,
  width: rect.width,
  height: rect.height,
});

/** The path of an element from the body, whatever its key: how `related` tells who holds whom. */
function treePathOf(element: Element): string {
  const steps: string[] = [];
  let current: Element | null = element;
  while (current && current.tagName !== "BODY" && current.tagName !== "HTML") {
    const parent: Element | null = current.parentElement;
    if (!parent) break;
    steps.unshift(
      `${current.tagName.toLowerCase()}:nth-child(${Array.from(parent.children).indexOf(current) + 1})`,
    );
    current = parent;
  }
  return ["body", ...steps].join(" > ");
}

/**
 * Each element of a laid-out document that writes a text of its own, with the boxes of that text and of what clips
 * it. `path` is the tree path (so `layoutFaults` knows who holds whom); `selector` finds it again.
 */
export function textBoxesOf(document: Document): (TextBox & { readonly selector: string })[] {
  const view = document.defaultView;
  const body = document.body;
  if (!view || !body) return [];
  const out: (TextBox & { readonly selector: string })[] = [];
  for (const element of Array.from(body.querySelectorAll("*"))) {
    if (SKIPPED.has(element.tagName) || element.closest("svg")) continue;
    const texts = Array.from(element.childNodes).filter(
      (node) => node.nodeType === 3 && (node.textContent ?? "").trim() !== "",
    );
    if (texts.length === 0) continue;
    const style = view.getComputedStyle(element);
    if (style.visibility === "hidden" || style.display === "none") continue;
    const lines: Box[] = [];
    for (const text of texts) {
      const range = document.createRange();
      range.selectNodeContents(text);
      const rects =
        typeof range.getClientRects === "function" ? Array.from(range.getClientRects()) : [];
      for (const rect of rects) if (rect.width > 0 && rect.height > 0) lines.push(boxOf(rect));
    }
    if (lines.length === 0) continue;
    const clips: Box[] = [];
    for (let at: Element | null = element; at && at !== body; at = at.parentElement) {
      const own = view.getComputedStyle(at);
      if (
        own.overflowX !== "visible" ||
        own.overflowY !== "visible" ||
        own.textOverflow === "ellipsis"
      ) {
        const rect = at.getBoundingClientRect();
        // The box's inside, its borders aside.
        const left = Number.parseFloat(own.borderLeftWidth) || 0;
        const top = Number.parseFloat(own.borderTopWidth) || 0;
        const right = Number.parseFloat(own.borderRightWidth) || 0;
        const bottom = Number.parseFloat(own.borderBottomWidth) || 0;
        clips.push({
          x: rect.left + left,
          y: rect.top + top,
          width: rect.width - left - right,
          height: rect.height - top - bottom,
        });
      }
    }
    const content = texts
      .map((node) => node.textContent ?? "")
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    out.push({
      path: treePathOf(element),
      selector: pathOf(element),
      key: element.getAttribute("data-k"),
      text: content.length > 40 ? `${content.slice(0, 39)}…` : content,
      lines,
      clips,
    });
  }
  return out;
}

/** A measured fault as the card names it and the canvas outlines it: by the selector that finds its element again. */
export interface MeasuredFault {
  readonly kind: "cut" | "overlap";
  readonly selector: string;
  readonly key: string | null;
  readonly text: string;
  readonly other?: {
    readonly selector: string;
    readonly key: string | null;
    readonly text: string;
  };
}

/** The faults of a laid-out document, each naming its element by the selector that finds it again. */
export function measureLayout(
  document: Document,
  page: { readonly width: number },
): MeasuredFault[] {
  const boxes = textBoxesOf(document);
  const selectors = new Map(boxes.map((box) => [box.path, box.selector]));
  return layoutFaults(boxes, page).map((fault) => ({
    kind: fault.kind,
    selector: selectors.get(fault.path) ?? fault.path,
    key: fault.key,
    text: fault.text,
    ...(fault.other
      ? {
          other: {
            selector: selectors.get(fault.other.path) ?? fault.other.path,
            key: fault.other.key,
            text: fault.other.text,
          },
        }
      : {}),
  }));
}

/** Where the elements a selector finds stand in a laid-out document, in its CSS pixels. */
export function boxesOf(document: Document, selector: string): Box[] {
  try {
    return Array.from(document.querySelectorAll(selector))
      .map((element) => boxOf(element.getBoundingClientRect()))
      .filter((box) => box.width > 0 && box.height > 0);
  } catch {
    // A selector the browser does not read (a rule's prelude): nothing to outline.
    return [];
  }
}

/** A link of the mockup played by "Jouer" (KO-806): the screen its element opens and where the element stands. */
export interface GotoLink {
  /** The screen it opens (`data-goto="S-06"`). */
  readonly goto: string;
  /** The start of its text, for its name. */
  readonly text: string;
  readonly box: Box;
}

const SCREEN_ID = /^S-\d{2,4}$/;

/**
 * The elements of a laid-out document that carry `data-goto`, in the document's order (an element inside another comes
 * after it, so it is laid over it), each with the screen it opens and its box in the document's CSS pixels. A value
 * that is not a screen's id, and an element not laid out, are left out.
 */
export function gotoLinksOf(document: Document): GotoLink[] {
  const body = document.body;
  if (!body) return [];
  return Array.from(body.querySelectorAll("[data-goto]")).flatMap((element) => {
    const goto = (element.getAttribute("data-goto") ?? "").trim().toUpperCase();
    const box = boxOf(element.getBoundingClientRect());
    if (!SCREEN_ID.test(goto) || box.width <= 0 || box.height <= 0) return [];
    const text = (element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    return [{ goto, text, box }];
  });
}

/** An element of the mockup the Retouche tab can select (KO-807): its `data-k`, what it is, what it says, where it is. */
export interface KeyedElement {
  /** Its `data-k`. */
  readonly key: string;
  /** Its tag, lower case (`button`), or `button` for an element whose role is one. */
  readonly tag: string;
  /** Its text as a retouch replaces it (an input's value), or null when it holds several texts. */
  readonly text: string | null;
  /** The start of all it says, to name it (`Continuer vers le paiement`). */
  readonly label: string;
  /** The charte's component it is drawn as (`data-component`), or null. */
  readonly component: string | null;
  /** Its margin above as laid out, in the page's CSS pixels. */
  readonly marginAbove: number;
  /** Its corner's radius, in the page's CSS pixels: the outline follows it. */
  readonly radius: number;
  readonly box: Box;
}

const TEXT_SKIPPED = new Set(["SVG", "STYLE", "TITLE", "svg"]);

/** The non-blank texts inside an element, its `<svg>`, `<style>` and `<title>` aside (as `retouchDocument` counts them). */
function ownTextsOf(element: Element): string[] {
  const out: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      const text = node.textContent ?? "";
      if (text.trim() !== "") out.push(text);
      return;
    }
    if (node.nodeType !== 1) return;
    if (TEXT_SKIPPED.has((node as Element).tagName)) return;
    for (const child of Array.from(node.childNodes)) walk(child);
  };
  for (const child of Array.from(element.childNodes)) walk(child);
  return out;
}

/**
 * The elements of a laid-out document that carry `data-k`, in the document's order (an element inside another comes
 * after it, so its hit area lies over its parent's), each with what the Retouche tab shows of it. An element not laid
 * out is left out.
 */
export function keyedElementsOf(document: Document): KeyedElement[] {
  const body = document.body;
  const view = document.defaultView;
  if (!body || !view) return [];
  const seen = new Set<string>();
  return Array.from(body.querySelectorAll("[data-k]")).flatMap((element) => {
    const key = element.getAttribute("data-k") ?? "";
    const box = boxOf(element.getBoundingClientRect());
    if (!key || seen.has(key) || box.width <= 0 || box.height <= 0) return [];
    seen.add(key);
    const tag = element.tagName.toLowerCase();
    const input = tag === "input";
    const texts = input ? [] : ownTextsOf(element);
    const text = input
      ? (element.getAttribute("value") ?? element.getAttribute("placeholder") ?? "")
      : texts.length > 1
        ? null
        : (texts[0] ?? "").replace(/\s+/g, " ").trim();
    const label = (input ? (text ?? "") : (element.textContent ?? "")).replace(/\s+/g, " ").trim();
    const style = view.getComputedStyle(element);
    const margin = Number.parseFloat(style.getPropertyValue("margin-top"));
    const radius = Number.parseFloat(style.borderTopLeftRadius);
    return [
      {
        key,
        tag: element.getAttribute("role") === "button" ? "button" : tag,
        text,
        label: label.length > 40 ? `${label.slice(0, 39)}…` : label,
        component: element.getAttribute("data-component"),
        marginAbove: Number.isFinite(margin) ? Math.round(margin) : 0,
        radius: Number.isFinite(radius) ? radius : 0,
        box,
      },
    ];
  });
}
