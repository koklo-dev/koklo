/**
 * The elements of a mockup that carry `data-k`, read from a laid-out copy of its document (KO-807, moved here in KO-809
 * so the client's screen page reads them too): what each is, what it says and where it stands, in the document's CSS
 * pixels. The frame people see runs no script and has an opaque origin, so the window reads a hidden copy instead
 * (`MockupProbe`) and lays its own hit areas over the frame.
 */

/** A box in a document's CSS pixels. */
export interface MockupBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const boxOf = (rect: DOMRect | DOMRectReadOnly): MockupBox => ({
  x: rect.left,
  y: rect.top,
  width: rect.width,
  height: rect.height,
});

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
  readonly box: MockupBox;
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
