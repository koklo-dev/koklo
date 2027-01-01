/**
 * Koklo's check of a mockup (KO-803), pure: run by `saveMockup` on every new revision and stored with it, so the team
 * does not review by eye what a machine can check. One line per rule, passed or a warning (a warning never blocks):
 *
 * - `charte`: every colour is a charte colour or derived from one (`colors.ts`), every font a charte font or its
 *   fallback (generic families allowed); a warning names each colour or font and where it is used, on which support.
 *   `nocharte` when the Design has no charte to compare with.
 * - `criteria:F-007`, one per feature of the screen: each acceptance criterion has an element marked
 *   `data-criterion="F-007.2"` (the criterion's position in the feature, from 1) on one of the supports drawn.
 * - `texts`, when the sheet says its exact texts: each one is written in the mockup (whitespace aside).
 * - `states`, when the sheet lists states to code: each one is drawn by an element marked `data-state` with the state's
 *   name, as written or as a slug (`data-state="telephone-mal-ecrit"`). A state written `Message « … »` (or only in
 *   guillemets) is a message the screen shows: the line says "Le message « … » n'est pas dessiné".
 *
 * Whether a text is cut or overlaps another is not here: only a browser lays the page out, so the canvas measures it
 * (`ui/render/layout.ts`) and adds its line to the card.
 */
import { type DefaultTreeAdapterMap, parse } from "parse5";
import { colorTokensIn, hexOf, isCharteColor, parseColor, type Rgb } from "./colors.ts";
import { declarationsOf, familiesOf, rulesOf, shorthandFamiliesOf } from "./css.ts";
import type { SupportId } from "./screens.ts";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];

export type CheckItemKind = "color" | "font" | "criterion" | "text" | "message" | "state";

export interface CheckItem {
  readonly value: string;
  readonly kind?: CheckItemKind;
  readonly support?: SupportId;
  readonly where?: string;
}

export interface CheckLine {
  readonly id: string;
  readonly status: "passed" | "warning";
  /** The line in English, for the agents (Koklo's retry, the CLI, MCP). */
  readonly detail?: string;
  readonly count?: { readonly done: number; readonly total: number };
  readonly items?: readonly CheckItem[];
}

export interface MockupCheck {
  readonly lines: readonly CheckLine[];
}

export interface CheckInput {
  /** The sanitized document of each support drawn in the revision (kept ones included). */
  readonly documents: Partial<Record<SupportId, string>>;
  /** The charte: its colours (`#4a2545`) and its fonts with their fallbacks; null when the Design has none. */
  readonly charte: {
    readonly colors: readonly string[];
    readonly fonts: readonly string[];
    readonly fallbacks: readonly string[];
  } | null;
  /** The sheet's exact texts, in reading order; empty when it says none. */
  readonly texts: readonly string[];
  /** The screen's features and how many acceptance criteria each has (null when the Functional spec cannot say). */
  readonly features: readonly { readonly id: string; readonly criteria: number | null }[];
  /** The states to code. */
  readonly states: readonly string[];
}

const SUPPORT_ORDER: readonly SupportId[] = ["phone", "desktop", "tablet"];

/** How many items a line names at most (the stored format keeps 50). */
const MAX_ITEMS = 20;

/** The font families any page may fall back to: they name no font. */
const GENERIC_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "math",
  "emoji",
  "fangsong",
  "inherit",
  "initial",
  "unset",
  "revert",
  "revert-layer",
  "-apple-system",
  "blinkmacsystemfont",
]);

/** The SVG and legacy attributes that carry a colour. */
const COLOR_ATTRIBUTES = new Set([
  "fill",
  "stroke",
  "stop-color",
  "flood-color",
  "lighting-color",
  "color",
  "bgcolor",
]);

/** Properties whose value names fonts, not colours: a variable named after a font (`--font-titres`), not its size. */
const FONT_PROPERTY =
  /^(?:font|font-family|--(?![\w-]*(?:size|weight|style|stretch|variant|height|spacing))[\w-]*(?:font|family)[\w-]*)$/i;

/** A text the way the check compares it: no-break spaces and runs of whitespace as one space. */
const squeeze = (text: string) => text.replace(/[\s\u00a0\u202f]+/g, " ").trim();

/** `Téléphone mal écrit` as a `data-state` may write it: `telephone-mal-ecrit`. */
export const slugOf = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** A state to code as the check names it: a message the screen shows (`Message « … »`, `« … »`), or a state. */
export function stateOf(label: string): { kind: "message" | "state"; name: string } {
  const message = /^(?:message\s*)?[«"“]\s*(.+?)\s*[»"”]$/i.exec(label.trim());
  return message
    ? { kind: "message", name: message[1] as string }
    : { kind: "state", name: label.trim() };
}

const attribute = (element: Element, name: string) =>
  element.attrs.find((item) => item.name === name && !item.prefix)?.value;

function* elementsOf(node: Node): Generator<Element> {
  if ("tagName" in node) yield node as Element;
  if ("childNodes" in node) {
    for (const child of (node as Element).childNodes) yield* elementsOf(child);
  }
  if ("content" in node && (node as { content?: Node }).content) {
    yield* elementsOf((node as { content: Node }).content);
  }
}

/** The selector that finds an element again: its `data-k`, else its path from the body. */
function selectorOf(element: Element): string {
  const key = attribute(element, "data-k");
  if (key) return `[data-k="${key.replace(/["\\]/g, "\\$&")}"]`;
  const steps: string[] = [];
  let current: Element | null = element;
  while (current && current.tagName !== "html") {
    const parent = current.parentNode as Element | null;
    if (!parent || !("tagName" in parent) || current.tagName === "body") {
      steps.unshift(current.tagName);
      break;
    }
    const siblings = parent.childNodes.filter((child) => "tagName" in child);
    steps.unshift(`${current.tagName}:nth-child(${siblings.indexOf(current) + 1})`);
    current = parent;
  }
  return steps.join(" > ");
}

/** The document's text, its elements' texts joined with a space and without, so a text split by a tag is found. */
function textsOf(root: Node): { spaced: string; joined: string } {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeName === "#text") {
      parts.push((node as DefaultTreeAdapterMap["textNode"]).value);
      return;
    }
    if (!("tagName" in node)) {
      if ("childNodes" in node) for (const child of (node as Element).childNodes) walk(child);
      return;
    }
    const element = node as Element;
    if (["style", "head", "title", "script", "svg"].includes(element.tagName)) return;
    for (const name of ["placeholder", "value", "alt", "aria-label"]) {
      const value = attribute(element, name);
      if (value) parts.push(` ${value} `);
    }
    parts.push("\uE000");
    for (const child of element.childNodes) walk(child);
    parts.push("\uE000");
  };
  walk(root);
  const raw = parts.join("");
  return {
    spaced: squeeze(raw.replace(/\uE000/g, " ")),
    joined: squeeze(raw.replace(/\uE000/g, "")),
  };
}

interface Parsed {
  readonly support: SupportId;
  readonly elements: readonly Element[];
  readonly text: { spaced: string; joined: string };
  readonly rules: ReturnType<typeof rulesOf>;
}

function parsedOf(support: SupportId, html: string): Parsed {
  const document = parse(html, { scriptingEnabled: false });
  const elements = [...elementsOf(document)];
  const css = elements
    .filter((element) => element.tagName === "style")
    .map((element) =>
      element.childNodes
        .map((child) =>
          child.nodeName === "#text" ? (child as DefaultTreeAdapterMap["textNode"]).value : "",
        )
        .join(""),
    )
    .join("\n");
  const body = elements.find((element) => element.tagName === "body") ?? document;
  return { support, elements, text: textsOf(body), rules: rulesOf(css) };
}

/** Pushes an item once (same value, support and place). */
function add(items: CheckItem[], item: CheckItem) {
  if (
    items.some(
      (other) =>
        other.value === item.value && other.support === item.support && other.where === item.where,
    )
  )
    return;
  items.push(item);
}

function charteLine(
  parsed: readonly Parsed[],
  charte: NonNullable<CheckInput["charte"]>,
): CheckLine {
  const palette = charte.colors.map(parseColor).filter((color): color is Rgb => color !== null);
  const fonts = new Set(
    [...charte.fonts, ...charte.fallbacks].flatMap(familiesOf).map((font) => font.toLowerCase()),
  );
  const items: CheckItem[] = [];
  const read = (support: SupportId, where: string, property: string, value: string) => {
    if (FONT_PROPERTY.test(property)) {
      const families =
        property === "font"
          ? shorthandFamiliesOf(value)
          : property === "font-family" || /^--/.test(property)
            ? familiesOf(value)
            : [];
      for (const family of families) {
        if (/^var\(/i.test(family) || GENERIC_FAMILIES.has(family.toLowerCase())) continue;
        if (/^[\d.]+\w*$/.test(family)) continue;
        if (!fonts.has(family.toLowerCase()))
          add(items, { value: family, kind: "font", support, where });
      }
      return;
    }
    for (const token of colorTokensIn(value)) {
      const color = parseColor(token);
      if (color && !isCharteColor(color, palette)) {
        add(items, { value: hexOf(color), kind: "color", support, where });
      }
    }
  };
  for (const document of parsed) {
    for (const rule of document.rules) {
      if (/^@font-face/i.test(rule.selector)) continue;
      for (const declaration of rule.declarations) {
        read(document.support, rule.selector, declaration.property, declaration.value);
      }
    }
    for (const element of document.elements) {
      const style = attribute(element, "style");
      if (style) {
        for (const declaration of declarationsOf(style)) {
          read(document.support, selectorOf(element), declaration.property, declaration.value);
        }
      }
      for (const item of element.attrs) {
        if (item.prefix || !COLOR_ATTRIBUTES.has(item.name)) continue;
        read(document.support, selectorOf(element), "color", item.value);
      }
    }
  }
  if (items.length === 0) {
    return {
      id: "charte",
      status: "passed",
      detail: "Only the charte's colours and fonts are used.",
    };
  }
  const shown = items.slice(0, MAX_ITEMS);
  return {
    id: "charte",
    status: "warning",
    detail: `Outside the charte: ${shown
      .map(
        (item) =>
          `${item.kind === "font" ? `font "${item.value}"` : item.value} in ${item.where} (${item.support})`,
      )
      .join(", ")}.`,
    items: shown,
  };
}

function criteriaLines(parsed: readonly Parsed[], features: CheckInput["features"]): CheckLine[] {
  const marked = new Set(
    parsed.flatMap((document) =>
      document.elements.flatMap((element) =>
        (attribute(element, "data-criterion") ?? "").split(/[\s,]+/).filter(Boolean),
      ),
    ),
  );
  return features.flatMap((feature): CheckLine[] => {
    const id = `criteria:${feature.id}`;
    if (feature.criteria === null) {
      return [
        {
          id,
          status: "warning",
          detail: `The criteria of ${feature.id} could not be read from the Functional spec.`,
        },
      ];
    }
    if (feature.criteria === 0) return [];
    const all = Array.from(
      { length: feature.criteria },
      (_, index) => `${feature.id}.${index + 1}`,
    );
    const missing = all.filter((criterion) => !marked.has(criterion));
    const count = { done: all.length - missing.length, total: all.length };
    if (missing.length === 0) {
      return [
        {
          id,
          status: "passed",
          detail: `The ${all.length} criteria of ${feature.id} have their element.`,
          count,
        },
      ];
    }
    return [
      {
        id,
        status: "warning",
        detail: `${count.done} of the ${count.total} criteria of ${feature.id} have their element (data-criterion): ${missing.join(", ")} missing.`,
        count,
        items: missing.slice(0, MAX_ITEMS).map((value) => ({ value, kind: "criterion" as const })),
      },
    ];
  });
}

function textsLine(parsed: readonly Parsed[], texts: readonly string[]): CheckLine[] {
  if (texts.length === 0) return [];
  const missing = texts.filter((text) => {
    const wanted = squeeze(text);
    return !parsed.some(
      (document) => document.text.spaced.includes(wanted) || document.text.joined.includes(wanted),
    );
  });
  const count = { done: texts.length - missing.length, total: texts.length };
  if (missing.length === 0) {
    return [{ id: "texts", status: "passed", detail: "Every text of the sheet is there.", count }];
  }
  return [
    {
      id: "texts",
      status: "warning",
      detail: `Texts of the sheet missing: ${missing.map((text) => `"${text}"`).join(", ")}.`,
      count,
      items: missing.slice(0, MAX_ITEMS).map((value) => ({ value, kind: "text" as const })),
    },
  ];
}

function statesLine(parsed: readonly Parsed[], states: readonly string[]): CheckLine[] {
  if (states.length === 0) return [];
  const drawn = new Set(
    parsed.flatMap((document) =>
      document.elements.flatMap((element) => {
        const value = attribute(element, "data-state");
        return value ? value.split(/\s+/).map(slugOf).concat(slugOf(value)) : [];
      }),
    ),
  );
  const missing = states.filter((label) => {
    const { name } = stateOf(label);
    return !drawn.has(slugOf(label)) && !drawn.has(slugOf(name));
  });
  const count = { done: states.length - missing.length, total: states.length };
  if (missing.length === 0) {
    return [{ id: "states", status: "passed", detail: "Every state to code is drawn.", count }];
  }
  return [
    {
      id: "states",
      status: "warning",
      detail: `States to code not drawn (data-state): ${missing.map((label) => `"${label}"`).join(", ")}.`,
      count,
      items: missing.slice(0, MAX_ITEMS).map((label) => {
        const state = stateOf(label);
        return { value: state.name, kind: state.kind };
      }),
    },
  ];
}

/** Koklo's check of a revision's documents against the charte and the screen's sheet. */
export function checkMockup(input: CheckInput): MockupCheck {
  const parsed = SUPPORT_ORDER.flatMap((support) => {
    const html = input.documents[support];
    return typeof html === "string" ? [parsedOf(support, html)] : [];
  });
  return {
    lines: [
      input.charte
        ? charteLine(parsed, input.charte)
        : {
            id: "nocharte",
            status: "warning" as const,
            detail: "The Design has no charte yet: colours and fonts are not checked.",
          },
      ...criteriaLines(parsed, input.features),
      ...textsLine(parsed, input.texts),
      ...statesLine(parsed, input.states),
    ],
  };
}
