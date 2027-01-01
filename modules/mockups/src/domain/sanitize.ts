/**
 * The sanitizer of a mockup's document (KO-802), pure: every document is cleaned before Koklo stores it, and again
 * before a screen renders it (a document pushed through git is read as it is). It parses the HTML as a browser does
 * (parse5, the WHATWG algorithm) and writes back only what an allow list keeps: the document's structure, its texts,
 * its inline CSS and `<style>` blocks, the `data-*` keys (`data-k`, `data-criterion`, `data-state`, `data-goto`) and
 * the attributes a static page needs. Scripts, event attributes, `javascript:` and external URLs, frames, embedded
 * objects, forms' actions, `<base>`, `<link>` and `<meta http-equiv>` are dropped, and each kind of removal is
 * reported. A document above 512 KB is refused whole. The rendering frame has no script and no origin anyway: this is
 * the first of two locks, and what the coding agent reads is what the team saw.
 */
import { type DefaultTreeAdapterMap, parse } from "parse5";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];

/** The most a support's document may weigh, in bytes of UTF-8 (512 KB), as the spec format says. */
export const DOCUMENT_MAX_BYTES = 512 * 1024;

export const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;

export type Sanitized =
  | {
      readonly ok: true;
      readonly html: string;
      /** What was removed, each kind once, in the order met: `<script>`, `onclick`, `url https://…`. */
      readonly removed: readonly string[];
    }
  | { readonly ok: false; readonly reason: "tooLarge"; readonly bytes: number };

const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";

/** Elements dropped with everything inside them. */
const DROPPED = new Set([
  "script",
  "noscript",
  "template",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "applet",
  "portal",
  "link",
  "base",
  "audio",
  "video",
  "source",
  "track",
  "math",
  "foreignObject",
  "animate",
  "animateMotion",
  "animateTransform",
  "set",
  "image",
  "feImage",
]);

/** The HTML elements kept. An element on neither list is unwrapped: its content stays, the element goes. */
const HTML_ELEMENTS = new Set([
  "html",
  "head",
  "body",
  "title",
  "meta",
  "style",
  "div",
  "span",
  "p",
  "a",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "small",
  "mark",
  "sub",
  "sup",
  "br",
  "hr",
  "wbr",
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",
  "section",
  "article",
  "header",
  "footer",
  "main",
  "nav",
  "aside",
  "figure",
  "figcaption",
  "blockquote",
  "pre",
  "code",
  "kbd",
  "time",
  "abbr",
  "address",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "caption",
  "colgroup",
  "col",
  "img",
  "picture",
  "canvas",
  "form",
  "fieldset",
  "legend",
  "label",
  "input",
  "button",
  "select",
  "option",
  "optgroup",
  "textarea",
  "progress",
  "meter",
  "output",
  "details",
  "summary",
  "dialog",
  "svg",
]);

const SVG_ELEMENTS = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "defs",
  "use",
  "symbol",
  "title",
  "desc",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
  "mask",
  "pattern",
  "style",
]);

const VOID = new Set(["area", "br", "col", "hr", "img", "input", "meta", "wbr"]);

const GLOBAL_ATTRIBUTES = new Set([
  "id",
  "class",
  "style",
  "title",
  "lang",
  "dir",
  "role",
  "hidden",
  "tabindex",
]);

const ELEMENT_ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  a: ["href"],
  img: ["src", "alt", "width", "height", "loading"],
  input: [
    "type",
    "value",
    "placeholder",
    "checked",
    "disabled",
    "readonly",
    "required",
    "name",
    "min",
    "max",
    "step",
    "maxlength",
    "autocomplete",
    "inputmode",
  ],
  button: ["type", "disabled", "name", "value"],
  label: ["for"],
  select: ["multiple", "disabled", "name", "required"],
  option: ["value", "selected", "disabled", "label"],
  optgroup: ["label", "disabled"],
  textarea: ["rows", "cols", "placeholder", "disabled", "readonly", "name", "required"],
  fieldset: ["disabled"],
  td: ["colspan", "rowspan", "headers"],
  th: ["colspan", "rowspan", "scope", "headers"],
  col: ["span"],
  colgroup: ["span"],
  ol: ["start", "reversed", "type"],
  li: ["value"],
  meta: ["charset", "name", "content"],
  progress: ["value", "max"],
  meter: ["value", "min", "max", "low", "high", "optimum"],
  time: ["datetime"],
  details: ["open"],
  dialog: ["open"],
  canvas: ["width", "height"],
  html: ["xmlns"],
};

const SVG_ATTRIBUTES = new Set([
  "viewBox",
  "xmlns",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-opacity",
  "fill-opacity",
  "fill-rule",
  "clip-rule",
  "clip-path",
  "mask",
  "opacity",
  "d",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "dx",
  "dy",
  "width",
  "height",
  "points",
  "transform",
  "offset",
  "stop-color",
  "stop-opacity",
  "gradientUnits",
  "gradientTransform",
  "patternUnits",
  "preserveAspectRatio",
  "text-anchor",
  "font-size",
  "font-weight",
  "font-family",
  "href",
  "aria-hidden",
  "focusable",
]);

/** A value that points outside the document: a scheme, or a network path. */
const EXTERNAL = /^\s*(?:[a-z][a-z0-9+.-]*:|\/\/|\\\\)/i;
/** The images a document may carry inside itself. */
const DATA_IMAGE = /^\s*data:image\/(?:png|jpe?g|gif|webp|avif);/i;
const DATA_FONT = /^\s*data:(?:font\/|application\/font-)/i;

const short = (value: string) => {
  const one = value.replace(/\s+/g, " ").trim();
  return one.length > 80 ? `${one.slice(0, 79)}…` : one;
};

class Report {
  readonly #seen = new Set<string>();
  readonly list: string[] = [];
  add(item: string): void {
    if (this.#seen.has(item)) return;
    this.#seen.add(item);
    this.list.push(item);
  }
}

const escapeText = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** CSS hex escapes (`\75 rl(`) written as the characters they stand for, so what is checked is what a browser reads. */
const unescapeCss = (css: string) =>
  css.replace(/\\([0-9a-f]{1,6})[ \t\n\r\f]?/gi, (_, hex: string) => {
    const code = Number.parseInt(hex, 16);
    return code === 0 || code > 0x10ffff ? "\uFFFD" : String.fromCodePoint(code);
  });

/**
 * A style sheet or a `style` attribute, kept but for what reaches outside: `@import` rules, `url()` to anything but an
 * image or a font carried inside the document, quoted URLs (`image-set("https://…")`), `expression()`, `behavior` and
 * `-moz-binding`. Comments go; `</` is escaped so the text never closes its `<style>`.
 */
function cleanCss(input: string, report: Report): string {
  let css = unescapeCss(input.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ""));
  css = css.replace(/@import\b[^;{}]*(?:;|$)/gi, (rule) => {
    report.add(`@import ${short(rule.replace(/^@import\s*/i, "").replace(/;$/, ""))}`);
    return "";
  });
  css = css.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi, (whole, a, b, c) => {
    const target = String(a ?? b ?? c ?? "");
    if (DATA_IMAGE.test(target) || DATA_FONT.test(target)) return whole;
    report.add(`url ${short(target) || "(empty)"}`);
    return "none";
  });
  css = css.replace(/(["'])((?:(?!\1)[^\\\n]|\\.)*)\1/g, (whole, _quote, text: string) => {
    if (!EXTERNAL.test(text) || DATA_IMAGE.test(text) || DATA_FONT.test(text)) return whole;
    report.add(`url ${short(text)}`);
    return '""';
  });
  css = css.replace(/\bexpression\s*\([^;}]*/gi, () => {
    report.add("expression()");
    return "none";
  });
  css = css.replace(/(?:-moz-binding|(?<![\w-])behavior)\s*:/gi, (property) => {
    report.add(property.replace(/\s*:$/, "").toLowerCase());
    return "--removed:";
  });
  return css.replace(/<\//g, "<\\/");
}

/** A style sheet or a `style` attribute cleaned the same way, and what was removed from it. */
export function sanitizeCss(css: string): {
  readonly css: string;
  readonly removed: readonly string[];
} {
  const report = new Report();
  return { css: cleanCss(css, report), removed: report.list };
}

/** Keeps an attribute, or says why it goes. */
function keptAttribute(
  element: Element,
  name: string,
  value: string,
  report: Report,
): string | undefined {
  const lower = name.toLowerCase();
  if (lower.startsWith("on")) {
    report.add(lower);
    return undefined;
  }
  const svg = element.namespaceURI === SVG_NS;
  const known =
    lower.startsWith("data-") ||
    lower.startsWith("aria-") ||
    GLOBAL_ATTRIBUTES.has(lower) ||
    (svg ? SVG_ATTRIBUTES.has(name) : (ELEMENT_ATTRIBUTES[element.tagName] ?? []).includes(lower));
  if (!known) {
    if (lower === "action" || lower === "formaction") report.add(`form ${lower}`);
    else report.add(lower);
    return undefined;
  }
  if (lower === "style") return cleanCss(value, report);
  if (lower === "href") {
    // Links inside the document only (`#total`, or `<use href="#icon">`); a screen links another with `data-goto`.
    if (value.trim().startsWith("#")) return value;
    report.add(/^\s*javascript:/i.test(value) ? "javascript: URL" : `url ${short(value)}`);
    return undefined;
  }
  if (lower === "src") {
    if (DATA_IMAGE.test(value)) return value;
    report.add(`url ${short(value)}`);
    return undefined;
  }
  if (element.tagName === "meta" && lower === "content" && EXTERNAL.test(value)) {
    report.add(`url ${short(value)}`);
    return undefined;
  }
  if (/^\s*javascript:/i.test(value)) {
    report.add("javascript: URL");
    return undefined;
  }
  return value;
}

function keptElement(element: Element, report: Report): "keep" | "drop" | "unwrap" {
  const name = element.tagName;
  if (DROPPED.has(name)) {
    report.add(`<${name}>`);
    return "drop";
  }
  if (element.namespaceURI === SVG_NS) {
    if (SVG_ELEMENTS.has(name)) return "keep";
    report.add(`<${name}>`);
    return "drop";
  }
  if (element.namespaceURI !== HTML_NS) {
    report.add(`<${name}>`);
    return "drop";
  }
  if (name === "meta") {
    // Only what describes the page: its charset, its viewport, its description.
    const equiv = element.attrs.some((attribute) => attribute.name === "http-equiv");
    if (equiv) {
      report.add("<meta http-equiv>");
      return "drop";
    }
    return "keep";
  }
  if (HTML_ELEMENTS.has(name)) return "keep";
  report.add(`<${name}>`);
  return "unwrap";
}

function attributesOf(element: Element, report: Report): string {
  return element.attrs
    .flatMap((attribute) => {
      const name = attribute.prefix ? `${attribute.prefix}:${attribute.name}` : attribute.name;
      // `xlink:href` is read as `href`: the same rule applies.
      const checked = attribute.prefix === "xlink" ? attribute.name : name;
      if (attribute.prefix && attribute.prefix !== "xlink") {
        report.add(name);
        return [];
      }
      const value = keptAttribute(element, checked, attribute.value, report);
      return value === undefined ? [] : [` ${checked}="${escapeAttribute(value)}"`];
    })
    .join("");
}

function write(node: Node, report: Report, out: string[]): void {
  if (node.nodeName === "#text") {
    const parent = (node as DefaultTreeAdapterMap["textNode"]).parentNode as Element | null;
    const text = (node as DefaultTreeAdapterMap["textNode"]).value;
    out.push(parent?.tagName === "style" ? cleanCss(text, report) : escapeText(text));
    return;
  }
  if (node.nodeName === "#comment" || node.nodeName === "#documentType") return;
  if (!("tagName" in node)) return;
  const element = node as Element;
  const verdict = keptElement(element, report);
  if (verdict === "drop") return;
  const children = () => {
    for (const child of element.childNodes) write(child, report, out);
  };
  if (verdict === "unwrap") {
    children();
    return;
  }
  out.push(`<${element.tagName}${attributesOf(element, report)}>`);
  if (element.namespaceURI === HTML_NS && VOID.has(element.tagName)) return;
  children();
  out.push(`</${element.tagName}>`);
}

/**
 * The document cleaned: what the allow list keeps, written back as HTML with its doctype, and what was removed. A
 * document above 512 KB (in bytes of UTF-8) is refused before it is read.
 */
export function sanitizeDocument(html: string): Sanitized {
  const bytes = utf8Bytes(html);
  if (bytes > DOCUMENT_MAX_BYTES) return { ok: false, reason: "tooLarge", bytes };
  const report = new Report();
  const document = parse(html, { scriptingEnabled: false });
  const out: string[] = ["<!doctype html>\n"];
  for (const child of document.childNodes) write(child, report, out);
  return { ok: true, html: out.join(""), removed: report.list };
}
