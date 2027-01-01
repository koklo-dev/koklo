/**
 * The Design spec written in Koklo (sprint 7, KO-701): the design system (`design/system.yaml`), the supports the
 * screens are drawn and validated on (`design/supports.yaml`), the list of screens and its steps
 * (`design/screens.yaml`), one file per screen (`design/screens/S-01.yaml`) and the journeys
 * (`design/flows/P-<slug>.yaml`). YAML with English keys in snake_case; the data Koklo holds is the same in camelCase.
 * The screens of the legacy format (`design/screens/S-01.json`, spec v1) are still read.
 */
import { stringify } from "yaml";
import { z } from "zod";
import { structIssue } from "./issue.ts";
import { loadJson, loadYaml, tooLarge } from "./parse/yaml.ts";
import { type EntityParse, parseWithSchema, rawId } from "./parse/zod-issues.ts";

const oneLine = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !/[\p{Cc}\u2028\u2029]/u.test(value), "must stay on one line");
const label = (max: number) => oneLine(max).pipe(z.string().trim().min(1));

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const DESIGN_SCREEN_ID = /^S-\d{2,4}$/;
export const DESIGN_JOURNEY_ID = /^P-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FEATURE_ID = /^F-\d{3,6}$/;

/** The supports a screen is drawn on, in the order the boards list them. */
export const DESIGN_SUPPORTS = ["phone", "desktop", "tablet"] as const;
export type DesignSupportId = (typeof DESIGN_SUPPORTS)[number];

/** Who did a step and when: a person's id, or `koklo` for what Koklo proposed. */
const Step = z.strictObject({
  by: z.string().min(1).max(80),
  at: z.iso.datetime({ offset: true }),
});
export type DesignStep = z.infer<typeof Step>;

/**
 * A proposal's three steps (KO-702, KO-703, KO-707): proposed by Koklo, accepted by the team, validated by the client.
 * `sent` is when the team last sent the accepted proposal to the client to validate (KO-703); it stays `accepted` meanwhile.
 */
const Steps = {
  state: z.enum(["proposed", "accepted", "validated"]),
  proposed: Step.optional(),
  accepted: Step.optional(),
  sent: Step.optional(),
  validated: Step.optional(),
};

const Color = z.strictObject({
  name: label(60),
  value: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  usage: oneLine(200),
});

/** A font size per support, in px. */
const Sizes = z
  .strictObject({
    phone: z.number().int().min(8).max(200).optional(),
    desktop: z.number().int().min(8).max(200).optional(),
    tablet: z.number().int().min(8).max(200).optional(),
  })
  .refine((sizes) => Object.keys(sizes).length > 0, "at least one support");

const Typeface = z.strictObject({
  font: label(80),
  fallback: oneLine(80),
  weight: z.number().int().min(100).max(900),
  sizes: Sizes,
  lineHeight: z.number().min(0.8).max(3),
});

const px = (min: number, max: number) => z.number().int().min(min).max(max);

/**
 * How a component is drawn, as the team set it by hand in the inspector (KO-705): its fill and its text taken from the
 * charte's colours (by name), the text's size and weight, its corner radius, height and inline padding, in px. Each
 * part is optional: what is left out is drawn from the component's tokens, as before.
 */
const ComponentLook = z.strictObject({
  fill: label(60).optional(),
  text: z
    .strictObject({
      color: label(60),
      size: px(8, 96),
      weight: z.number().int().min(100).max(900),
    })
    .optional(),
  radius: px(0, 100).optional(),
  height: px(16, 200).optional(),
  padding: px(0, 100).optional(),
});
export type DesignComponentLook = z.infer<typeof ComponentLook>;

const Component = z.strictObject({
  name: label(80),
  role: oneLine(200),
  /** The names of the colours and typefaces it uses. */
  tokens: z.array(label(80)).max(20),
  /** The states it has besides its normal one (pressed, disabled…). */
  states: z.array(label(40)).max(10),
  look: ComponentLook.optional(),
});

/** `design/system.yaml`: the design system, with its own revision number (`version 2 de la charte`). */
export const DesignSystemSchema = z.strictObject({
  revision: z.number().int().min(1).max(10_000),
  ...Steps,
  colors: z.array(Color).max(16),
  typography: z.strictObject({ titles: Typeface, text: Typeface }),
  components: z.array(Component).max(40),
  /** Why Koklo proposed it, one sentence each. */
  why: z.array(label(400)).max(10),
  /** The words the typography sample shows, in the product's own terms (KO-702): a title and a line of text. */
  sample: z.strictObject({ title: label(80), text: label(120) }).optional(),
  /** What Koklo proposed it from (KO-702): whether the client's logo was there, and how many features of the version. */
  basis: z
    .strictObject({ logo: z.boolean(), features: z.number().int().min(0).max(100_000) })
    .optional(),
});
export type DesignSystem = z.infer<typeof DesignSystemSchema>;

/** `design/supports.yaml`: the supports the screens are drawn and validated on (KO-706). */
export const DesignSupportsSchema = z.strictObject({
  supports: z
    .array(
      z.strictObject({
        id: z.enum(DESIGN_SUPPORTS),
        /** `first`: drawn first; `then`: drawn next; `excluded`: not in the version. */
        priority: z.enum(["first", "then", "excluded"]),
        width: z.number().int().min(240).max(3840),
        /** The client validates every screen on it. */
        clientValidates: z.boolean(),
      }),
    )
    .max(DESIGN_SUPPORTS.length)
    .refine(
      (supports) => new Set(supports.map((item) => item.id)).size === supports.length,
      "a support is listed twice",
    ),
});
export type DesignSupports = z.infer<typeof DesignSupportsSchema>;

/** `design/screens.yaml`: where the list of screens stands (KO-707): proposed, accepted, validated by the client. */
export const DesignScreenListSchema = z.strictObject(Steps);
export type DesignScreenList = z.infer<typeof DesignScreenListSchema>;

/** Where a screen stands: listed, to draw, drawn and to review, with the client, validated by her. */
export const DESIGN_SCREEN_STATES = [
  "proposed",
  "to_draw",
  "to_review",
  "with_client",
  "validated",
] as const;
export type DesignScreenState = (typeof DESIGN_SCREEN_STATES)[number];

/** `design/screens/S-01.yaml`: one screen and what the coding agent receives for it (KO-709). */
export const DesignScreenSchema = z.strictObject({
  id: z.string().regex(DESIGN_SCREEN_ID),
  title: label(120),
  /** One line: what the screen is for. */
  purpose: oneLine(300),
  /** The journey it belongs to (`P-reserver`); null while it is in none. */
  journey: z.string().regex(DESIGN_JOURNEY_ID).nullable(),
  features: z.array(z.string().regex(FEATURE_ID)).max(50),
  /** The design system's components it uses, by name, or expects (`Barre d’étapes`); left out while none is said. */
  components: z.array(label(80)).max(30).optional(),
  /** The exact texts it shows, in reading order (`Choisissez un créneau`, `Continuer`); left out while none is said. */
  texts: z.array(label(300)).max(100).optional(),
  /** The states to code (empty, loading, error…). */
  states: z.array(label(200)).max(30),
  /** The data shown (`Créneau.début`). */
  data: z.array(label(200)).max(50),
  /** What differs on each support. */
  notes: z.strictObject({
    phone: oneLine(1000).optional(),
    desktop: oneLine(1000).optional(),
    tablet: oneLine(1000).optional(),
  }),
  state: z.enum(DESIGN_SCREEN_STATES),
  /** Set aside from the list (KO-707): by whom, when and why. */
  dismissed: Step.extend({ reason: label(300) }).optional(),
});
export type DesignScreen = z.infer<typeof DesignScreenSchema>;

/** `design/flows/P-<slug>.yaml`: a journey, its one-line description and the order of its screens. */
export const DesignJourneySchema = z.strictObject({
  id: z.string().regex(DESIGN_JOURNEY_ID),
  title: label(120),
  description: oneLine(300),
  /** Where it stands among the journeys. */
  position: z.number().int().min(1).max(1000),
  screens: z
    .array(z.string().regex(DESIGN_SCREEN_ID))
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, "a screen is listed twice"),
});
export type DesignJourney = z.infer<typeof DesignJourneySchema>;

/** The slug of a journey's file: `P-reserver` gives `reserver`. */
export const journeySlugOf = (id: string): string => id.replace(/^P-/, "");
export const isJourneySlug = (slug: string): boolean => SLUG.test(slug);

const snake = (key: string) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
const camel = (key: string) =>
  key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());

/** Renames every key of a plain value, deeply; arrays and scalars keep their values. */
function rekey(value: unknown, rename: (key: string) => string): unknown {
  if (Array.isArray(value)) return value.map((item) => rekey(item, rename));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [rename(key), rekey(item, rename)]),
  );
}

/** A value as a file of the Design spec: keys in snake_case (the mockups' files share it, KO-801). */
export const emitYaml = (value: unknown): string =>
  stringify(rekey(value, snake), { lineWidth: 0, aliasDuplicateObjects: false });

/** A file of the Design spec; a `planned_for` it carries (a later sprint plans screens) is read past. */
export function readYaml<S extends z.ZodType>(
  schema: S,
  path: string,
  content: string,
): EntityParse<z.output<S>> {
  const big = tooLarge(path, content);
  if (big) return { ok: false, issues: [big] };
  const loaded = loadYaml(path, content);
  if (!loaded.ok) return loaded;
  if (loaded.data === null || typeof loaded.data !== "object" || Array.isArray(loaded.data)) {
    const message = "A YAML mapping is expected.";
    return { ok: false, issues: [structIssue("STRUCT_SCHEMA_VIOLATION", path, message)] };
  }
  const { planned_for: _planned, ...raw } = loaded.data as Record<string, unknown>;
  const data = rekey(raw, camel);
  return parseWithSchema(schema, path, data, rawId(data));
}

export const emitDesignSystem = (system: DesignSystem): string =>
  emitYaml(DesignSystemSchema.parse(system));
export const parseDesignSystem = (path: string, content: string) =>
  readYaml(DesignSystemSchema, path, content);

export const emitDesignSupports = (supports: DesignSupports): string =>
  emitYaml(DesignSupportsSchema.parse(supports));
export const parseDesignSupports = (path: string, content: string) =>
  readYaml(DesignSupportsSchema, path, content);

export const emitDesignScreenList = (list: DesignScreenList): string =>
  emitYaml(DesignScreenListSchema.parse(list));
export const parseDesignScreenList = (path: string, content: string) =>
  readYaml(DesignScreenListSchema, path, content);

export const emitDesignScreen = (screen: DesignScreen): string =>
  emitYaml(DesignScreenSchema.parse(screen));
export const parseDesignScreen = (path: string, content: string) =>
  readYaml(DesignScreenSchema, path, content);

export const emitDesignJourney = (journey: DesignJourney): string =>
  emitYaml(DesignJourneySchema.parse(journey));
export const parseDesignJourney = (path: string, content: string) =>
  readYaml(DesignJourneySchema, path, content);

/**
 * A screen of the legacy format (`design/screens/S-01.json`, spec v1: a component tree with French keys), read as a
 * screen of the Design spec: its number, features and states. It has no title or journey; it is to draw. Koklo writes
 * it back as `S-01.yaml` (format 4).
 */
export function parseLegacyDesignScreen(path: string, content: string): EntityParse<DesignScreen> {
  const loaded = loadJson(path, content);
  if (!loaded.ok) return loaded;
  const raw = (loaded.data ?? {}) as Record<string, unknown>;
  const strings = (value: unknown) =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  const id = typeof raw.id === "string" ? raw.id : (path.split("/").at(-1) ?? "").split(".")[0];
  const data = {
    id,
    title: id,
    purpose: "",
    journey: null,
    features: strings(raw.features),
    states: strings(raw.etats),
    data: [],
    notes: {},
    state: "to_draw",
  };
  return parseWithSchema(DesignScreenSchema, path, data, id);
}
