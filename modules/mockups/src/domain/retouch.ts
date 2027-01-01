/**
 * A retouch by hand (KO-807), pure: an element of a mockup, found by its `data-k`, gets a new text, one of the charte's
 * components or a new margin above it, in the document of a support. `mockups.retouch` runs it on every support that
 * holds the element and saves the documents it changed as a new revision (`saveMockup`: sanitized again, checked).
 * The document is parsed as a browser does (parse5) and written back whole; the sanitizer then writes it once more,
 * so what is stored is always what the allow list keeps. Also the data Koklo reads to retouch a screen itself
 * (`retouchData`).
 */
import { type DefaultTreeAdapterMap, defaultTreeAdapter, parse, serialize } from "parse5";
import { declarationsOf } from "./css.ts";
import { SUPPORT_IDS, type SupportId } from "./screens.ts";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];
type TextNode = DefaultTreeAdapterMap["textNode"];

/** How a component of the charte is drawn (design.system's `look`), its colours by name. */
export interface ComponentLook {
  readonly fill?: string | undefined;
  readonly text?:
    | { readonly color: string; readonly size: number; readonly weight: number }
    | undefined;
  readonly radius?: number | undefined;
  readonly height?: number | undefined;
  readonly padding?: number | undefined;
}

/** A component to give the element: its name (written as `data-component`) and, when the charte says, its look. */
export interface RetouchComponent {
  readonly name: string;
  /** The declarations its look gives, already resolved (`componentStyle`); empty when the charte draws it from tokens. */
  readonly style: readonly (readonly [string, string])[];
}

export interface RetouchChange {
  /** The element's new text (or an input's value). */
  readonly text?: string | undefined;
  /** The component it now is; null takes its component away. */
  readonly component?: RetouchComponent | null | undefined;
  /** Its margin above, in the support's CSS px. */
  readonly marginAbove?: number | undefined;
}

export type RetouchOutcome =
  | { readonly kind: "missing" }
  /** The element holds several texts (a field with its label and its value): its text is not one to replace. */
  | { readonly kind: "noText" }
  | { readonly kind: "same" }
  | { readonly kind: "changed"; readonly html: string };

/** The properties a component's look sets, and so takes away from the element's own inline style first. */
const LOOK_PROPERTIES = [
  "background",
  "background-color",
  "color",
  "font-size",
  "font-weight",
  "border-radius",
  "height",
  "min-height",
  "padding-inline",
  "padding-left",
  "padding-right",
];

const MARGIN_PROPERTIES = ["margin-top", "margin-block-start"];

const isElement = (node: Node): node is Element => "tagName" in node;
const isText = (node: Node): node is TextNode => node.nodeName === "#text";

function attributeOf(element: Element, name: string): string | undefined {
  return element.attrs.find((attribute) => attribute.name === name && !attribute.prefix)?.value;
}

function setAttribute(element: Element, name: string, value: string | null): void {
  const others = element.attrs.filter((attribute) => attribute.name !== name || attribute.prefix);
  element.attrs = value === null ? others : [...others, { name, value }];
}

/** The first element, in the document's order, whose `data-k` is the key. */
function findByKey(node: Node, key: string): Element | null {
  if (isElement(node) && attributeOf(node, "data-k") === key) return node;
  const children = "childNodes" in node ? node.childNodes : [];
  for (const child of children) {
    const found = findByKey(child, key);
    if (found) return found;
  }
  // A `<template>`'s content is not the page's.
  return null;
}

/** The non-blank texts inside an element, in order, its `<svg>`, `<style>` and `<title>` aside. */
function textsOf(element: Element): TextNode[] {
  const out: TextNode[] = [];
  const walk = (node: Node) => {
    if (isText(node)) {
      if (node.value.trim() !== "") out.push(node);
      return;
    }
    if (!isElement(node)) return;
    if (node.tagName === "svg" || node.tagName === "style" || node.tagName === "title") return;
    for (const child of node.childNodes) walk(child);
  };
  for (const child of element.childNodes) walk(child);
  return out;
}

/** What the element's text is: an input's value, else its one text; null when it holds several. */
export function textOfElement(element: Element): string | null {
  if (element.tagName === "input") {
    return attributeOf(element, "value") ?? attributeOf(element, "placeholder") ?? "";
  }
  const texts = textsOf(element);
  if (texts.length > 1) return null;
  return texts[0]?.value.replace(/\s+/g, " ").trim() ?? "";
}

/** A `style` attribute with some properties taken away and others added last (inline, so they win). */
function restyled(
  style: string | undefined,
  removed: readonly string[],
  added: readonly (readonly [string, string])[],
): string {
  const kept = declarationsOf(style ?? "").filter(
    (declaration) => !removed.includes(declaration.property),
  );
  return [
    ...kept.map((declaration) => `${declaration.property}: ${declaration.value}`),
    ...added.map(([property, value]) => `${property}: ${value}`),
  ].join("; ");
}

/** The text of an element replaced, its surrounding spaces kept: an input's value, else its one text run. */
function replaceText(element: Element, text: string): "noText" | "same" | "changed" {
  if (element.tagName === "input") {
    const name =
      attributeOf(element, "value") === undefined &&
      attributeOf(element, "placeholder") !== undefined
        ? "placeholder"
        : "value";
    if (attributeOf(element, name) === text) return "same";
    setAttribute(element, name, text);
    return "changed";
  }
  const texts = textsOf(element);
  if (texts.length > 1) return "noText";
  const only = texts[0];
  if (!only) {
    if (text === "") return "same";
    defaultTreeAdapter.insertText(element, text);
    return "changed";
  }
  const lead = /^\s*/.exec(only.value)?.[0] ?? "";
  const trail = /\s*$/.exec(only.value)?.[0] ?? "";
  const next = `${lead}${text}${trail}`;
  if (only.value.replace(/\s+/g, " ").trim() === text.replace(/\s+/g, " ").trim()) return "same";
  only.value = next;
  return "changed";
}

/**
 * The document with the element's retouch applied, or why not: the element is not in it, its text is not one to
 * replace, or nothing changes. A text, a component or a margin not given stays as it is.
 */
export function retouchDocument(html: string, key: string, change: RetouchChange): RetouchOutcome {
  const document = parse(html, { scriptingEnabled: false });
  const element = findByKey(document, key);
  if (!element) return { kind: "missing" };
  let changed = false;
  if (change.text !== undefined) {
    const result = replaceText(element, change.text);
    if (result === "noText") return { kind: "noText" };
    if (result === "changed") changed = true;
  }
  if (change.component !== undefined) {
    const before = attributeOf(element, "data-component") ?? null;
    const after = change.component?.name ?? null;
    if (before !== after) {
      setAttribute(element, "data-component", after);
      changed = true;
    }
    if (change.component && change.component.style.length > 0) {
      const style = attributeOf(element, "style");
      const next = restyled(style, LOOK_PROPERTIES, change.component.style);
      if (next !== (style ?? "")) {
        setAttribute(element, "style", next);
        changed = true;
      }
    }
  }
  if (change.marginAbove !== undefined) {
    const style = attributeOf(element, "style");
    const next = restyled(style, MARGIN_PROPERTIES, [["margin-top", `${change.marginAbove}px`]]);
    if (next !== (style ?? "")) {
      setAttribute(element, "style", next);
      changed = true;
    }
  }
  return changed ? { kind: "changed", html: serialize(document) } : { kind: "same" };
}

/** What the element is in a document, for the retouch's refusals and Koklo's data: its text, or null when not there. */
export function elementIn(
  html: string,
  key: string,
): { readonly text: string | null; readonly component: string | null } | null {
  const element = findByKey(parse(html, { scriptingEnabled: false }), key);
  if (!element) return null;
  return {
    text: textOfElement(element),
    component: attributeOf(element, "data-component") ?? null,
  };
}

/**
 * The declarations a component's look gives (KO-705's hand-set look: fill and text colour by name, text size and
 * weight, radius, height, inline padding), its colour names read in the charte; a colour the charte does not name is
 * left out. Nothing for a component drawn from its tokens.
 */
export function componentStyle(
  look: ComponentLook | null | undefined,
  colors: readonly { readonly name: string; readonly value: string }[],
): [string, string][] {
  if (!look) return [];
  const colour = (name: string | undefined) =>
    name === undefined
      ? undefined
      : colors.find((color) => color.name.toLowerCase() === name.toLowerCase())?.value;
  const out: [string, string][] = [];
  const fill = colour(look.fill);
  if (fill) out.push(["background", fill]);
  if (look.text) {
    const text = colour(look.text.color);
    if (text) out.push(["color", text]);
    out.push(["font-size", `${look.text.size}px`], ["font-weight", String(look.text.weight)]);
  }
  if (look.radius !== undefined) out.push(["border-radius", `${look.radius}px`]);
  if (look.height !== undefined) out.push(["min-height", `${look.height}px`]);
  if (look.padding !== undefined) out.push(["padding-inline", `${look.padding}px`]);
  return out;
}

/**
 * The current revision and the person's retouch, as Koklo reads them to draw the screen again from it (KO-807, the
 * draft's `replaces`): data, in English, the person's words quoted as theirs.
 */
export function retouchData(input: {
  readonly revision: number;
  readonly documents: Partial<Record<SupportId, string>>;
  readonly element: string | null;
}): string {
  return [
    `# The current mockup, version ${input.revision}: start from it and change only what the retouch asks`,
    ...(input.element
      ? [`The person selected the element data-k="${input.element}" for this retouch.`]
      : []),
    ...SUPPORT_IDS.flatMap((id) => {
      const html = input.documents[id];
      return html === undefined ? [] : [`## ${id}`, html];
    }),
  ].join("\n");
}
