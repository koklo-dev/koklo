/**
 * Koklo's proposal of a design system (KO-702), pure: the JSON object Koklo answers with (its schema for the provider),
 * the rules applied to it whoever wrote it (the model on the screen and MCP, Koklo in its conversation, a local agent),
 * and the texts it is proposed from. Proportionate (rule `cadrage-libre`): "L'essentiel" by default.
 */
import { FREE_FONTS, freeFontOf } from "./fonts.ts";
import {
  type DesignSystem,
  SUPPORT_IDS,
  SUPPORT_PRIORITIES,
  type Support,
  type Typeface,
} from "./spec.ts";

export const DRAFT_DEPTHS = ["essential", "complete"] as const;
export type DraftDepth = (typeof DRAFT_DEPTHS)[number];

/** What each depth keeps, cut in code whatever was written: "5 colours" is the essentials of a design system. */
export const DRAFT_LIMITS: Readonly<
  Record<DraftDepth, { colors: number; components: number; why: number }>
> = {
  essential: { colors: 5, components: 8, why: 4 },
  complete: { colors: 10, components: 20, why: 6 },
};

/** A colour, a typeface, a component, a support as a draft holds them (the model's JSON, or a caller's input). */
export interface DraftTypeface {
  readonly font: string;
  readonly fallback?: string;
  readonly weight?: number;
  readonly phone?: number;
  readonly desktop?: number;
  readonly lineHeight?: number;
}

export interface Draft {
  readonly colors: readonly {
    readonly name: string;
    readonly value: string;
    readonly usage?: string;
  }[];
  readonly typography: { readonly titles: DraftTypeface; readonly text: DraftTypeface };
  readonly components?: readonly {
    readonly name: string;
    readonly role?: string;
    readonly tokens?: readonly string[];
    readonly states?: readonly string[];
  }[];
  readonly supports?: readonly {
    readonly id: string;
    readonly priority: string;
    readonly width?: number;
    readonly clientValidates?: boolean;
  }[];
  readonly sample?: { readonly title: string; readonly text: string };
  readonly why?: readonly string[];
}

const TYPEFACE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["font", "fallback", "weight", "phone", "desktop", "lineHeight"],
  properties: {
    font: { type: "string", enum: FREE_FONTS.map((font) => font.name) },
    fallback: { type: "string" },
    weight: { type: "integer" },
    phone: { type: "integer" },
    desktop: { type: "integer" },
    lineHeight: { type: "number" },
  },
} as const;

/** The JSON schema handed to the provider: every key required, nothing else, the fonts from the free list. */
export const DRAFT_SCHEMA: Readonly<Record<string, unknown>> = {
  type: "object",
  additionalProperties: false,
  required: ["colors", "typography", "components", "supports", "sample", "why"],
  properties: {
    colors: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "value", "usage"],
        properties: {
          name: { type: "string" },
          value: { type: "string" },
          usage: { type: "string" },
        },
      },
    },
    typography: {
      type: "object",
      additionalProperties: false,
      required: ["titles", "text"],
      properties: { titles: TYPEFACE_SCHEMA, text: TYPEFACE_SCHEMA },
    },
    components: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "role", "tokens", "states"],
        properties: {
          name: { type: "string" },
          role: { type: "string" },
          tokens: { type: "array", items: { type: "string" } },
          states: { type: "array", items: { type: "string" } },
        },
      },
    },
    supports: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "priority", "width", "clientValidates"],
        properties: {
          id: { type: "string", enum: [...SUPPORT_IDS] },
          priority: { type: "string", enum: [...SUPPORT_PRIORITIES] },
          width: { type: "integer" },
          clientValidates: { type: "boolean" },
        },
      },
    },
    sample: {
      type: "object",
      additionalProperties: false,
      required: ["title", "text"],
      properties: { title: { type: "string" }, text: { type: "string" } },
    },
    why: { type: "array", items: { type: "string" } },
  },
};

/** One line, trimmed, at most `max` characters; empty when nothing is left. */
const line = (value: unknown, max: number): string =>
  typeof value === "string"
    ? value
        .replace(/[\p{Cc}\u2028\u2029]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
        .trim()
    : "";

const clamp = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const DEFAULT_SIZES = { titles: { phone: 28, desktop: 32 }, text: { phone: 15, desktop: 16 } };

function typefaceOf(draft: DraftTypeface, role: "titles" | "text"): Typeface | string {
  const font = freeFontOf(line(draft.font, 80));
  if (!font) return `the font "${line(draft.font, 80)}" is not a free font Koklo may propose`;
  const fallback = line(draft.fallback, 80) || font.fallback;
  return {
    font: font.name,
    fallback,
    weight: Math.round(clamp(draft.weight, 100, 900, 400) / 100) * 100,
    sizes: {
      phone: Math.round(clamp(draft.phone, 8, 200, DEFAULT_SIZES[role].phone)),
      desktop: Math.round(clamp(draft.desktop, 8, 200, DEFAULT_SIZES[role].desktop)),
    },
    lineHeight:
      Math.round(clamp(draft.lineHeight, 0.8, 3, role === "titles" ? 1.15 : 1.5) * 100) / 100,
  };
}

export interface DraftFacts {
  readonly depth: DraftDepth;
  /** Who proposed it: `koklo`, or the person whose agent wrote it. */
  readonly by: string;
  readonly at: string;
  readonly basis: { readonly logo: boolean; readonly features: number };
}

export type DraftResult =
  | { readonly ok: true; readonly system: DesignSystem; readonly supports: Support[] }
  | { readonly ok: false; readonly reason: string };

/**
 * A draft as the design system Koklo writes, state `proposed`, revision 1: texts kept on one line and to the spec's
 * lengths, the depth's limits cut in code (what is beyond them is dropped, never written), free fonts only, the tokens
 * of a component kept when they name a colour or a font of the system, the supports once each. Refused (with the reason,
 * in English) when it has fewer than two colours, a colour that is not `#rrggbb` or a font that is not free.
 */
export function systemOfDraft(draft: Draft, facts: DraftFacts): DraftResult {
  const limits = DRAFT_LIMITS[facts.depth];
  const colors: { name: string; value: string; usage: string }[] = [];
  for (const color of draft.colors ?? []) {
    const name = line(color.name, 60);
    const value = line(color.value, 7);
    if (!/^#[0-9a-fA-F]{6}$/.test(value))
      return { ok: false, reason: `the colour "${name}" is not #rrggbb` };
    if (!name || colors.some((kept) => kept.name.toLowerCase() === name.toLowerCase())) continue;
    colors.push({ name, value: value.toUpperCase(), usage: line(color.usage, 200) });
  }
  if (colors.length < 2) return { ok: false, reason: "a design system needs at least two colours" };
  const kept = colors.slice(0, limits.colors);
  const titles = typefaceOf(draft.typography?.titles ?? { font: "" }, "titles");
  const text = typefaceOf(draft.typography?.text ?? { font: "" }, "text");
  if (typeof titles === "string") return { ok: false, reason: titles };
  if (typeof text === "string") return { ok: false, reason: text };
  const tokenNames = new Map(
    [...kept.map((color) => color.name), titles.font, text.font].map((name) => [
      name.toLowerCase(),
      name,
    ]),
  );
  const components: DesignSystem["components"][number][] = [];
  for (const component of draft.components ?? []) {
    const name = line(component.name, 80);
    if (!name || components.some((item) => item.name.toLowerCase() === name.toLowerCase()))
      continue;
    const tokens = [
      ...new Set(
        (component.tokens ?? []).flatMap((token) => {
          const found = tokenNames.get(line(token, 80).toLowerCase());
          return found ? [found] : [];
        }),
      ),
    ].slice(0, 20);
    const states = [
      ...new Set((component.states ?? []).map((state) => line(state, 40)).filter(Boolean)),
    ].slice(0, 10);
    components.push({ name, role: line(component.role, 200), tokens, states });
  }
  const supports: Support[] = [];
  for (const support of draft.supports ?? []) {
    const id = SUPPORT_IDS.find((known) => known === support.id);
    const priority = SUPPORT_PRIORITIES.find((known) => known === support.priority);
    if (!id || !priority || supports.some((item) => item.id === id)) continue;
    const width = Math.round(
      clamp(support.width, 240, 3840, { phone: 390, desktop: 1440, tablet: 768 }[id]),
    );
    supports.push({
      id,
      priority,
      width,
      clientValidates: priority !== "excluded" && support.clientValidates === true,
    });
  }
  const sampleTitle = line(draft.sample?.title, 80);
  const sampleText = line(draft.sample?.text, 120);
  const why = (draft.why ?? [])
    .map((reason) => line(reason, 400))
    .filter(Boolean)
    .slice(0, limits.why);
  return {
    ok: true,
    system: {
      revision: 1,
      state: "proposed",
      proposed: { by: facts.by, at: facts.at },
      colors: kept,
      typography: { titles, text },
      components: components.slice(0, limits.components),
      why,
      ...(sampleTitle && sampleText ? { sample: { title: sampleTitle, text: sampleText } } : {}),
      basis: facts.basis,
    },
    supports,
  };
}

/** What the system says, as the data of the next proposal ("the proposal this one replaces"). */
export function describeSystem(system: DesignSystem): string {
  const face = (typeface: Typeface) => `${typeface.font} (${typeface.weight})`;
  return [
    "The design system proposed before, which this proposal replaces:",
    `Colours: ${system.colors.map((color) => `${color.name} ${color.value} (${color.usage})`).join("; ")}`,
    `Titles: ${face(system.typography.titles)}. Text: ${face(system.typography.text)}.`,
    `Components: ${system.components.map((component) => component.name).join(", ")}`,
    ...(system.why.length > 0 ? [`Why: ${system.why.join(" ")}`] : []),
  ].join("\n");
}

/** What the project says, as Koklo reads it. */
export interface DraftSources {
  /** The idea's pages that hold text, in order: their title in the spec and their text. */
  readonly pages: readonly { readonly title: string; readonly text: string }[];
  /** The version the features are planned for (`0.1.0`); null for a project without versions. */
  readonly version: string | null;
  readonly features: readonly {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
  }[];
  /** The main colour of the client's logo; null without a logo (or one that could not be read). */
  readonly logoColor: string | null;
  /** The supports the team already chose, which Koklo keeps. */
  readonly supports: readonly Support[];
}

const MAX_IDEA = 30_000;
const MAX_FEATURES = 12_000;

/** The texts handed to Koklo as data (ADR 0011), the idea first. */
export function sourceTexts(sources: DraftSources): string[] {
  const share = Math.floor(MAX_IDEA / Math.max(1, sources.pages.length));
  const features = sources.features
    .map(
      (feature) =>
        `- ${feature.id} ${feature.title}${feature.summary ? `: ${feature.summary}` : ""}`,
    )
    .join("\n")
    .slice(0, MAX_FEATURES);
  const version = sources.version ? `version ${sources.version}` : "the product";
  return [
    ...sources.pages.map((page) => `The idea, page "${page.title}":\n${page.text.slice(0, share)}`),
    sources.features.length > 0
      ? `The ${sources.features.length} features of ${version}:\n${features}`
      : `No feature is written for ${version} yet.`,
    sources.logoColor
      ? `The client's logo: its main colour is ${sources.logoColor}.`
      : "The client gave no logo: propose from the idea alone.",
    ...(sources.supports.length > 0
      ? [
          `Supports the team already chose: ${sources.supports
            .map((support) => `${support.id} ${support.priority} ${support.width}px`)
            .join(", ")}.`,
        ]
      : []),
  ];
}
