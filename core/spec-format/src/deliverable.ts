/**
 * The shared pieces of the engine's deliverables (sprint 13, KO-1301): Data, Technical and Architecture, then Security
 * and Quality (sprint 15), store their items the same way. Each item is one file at a fixed path (`data/tables/<id>.yaml`),
 * its keys in English snake_case, carrying the Functional spec's review envelope (`proposed_by`, `to_review`,
 * `reviewed`, `proposed_why`, `added_in`; `planned_for` is added by the sync as for a feature). A deliverable's groups are
 * one ordered file keyed by section (`<root>/groups.yaml`), and the summary its client reads is `<root>/summary.yaml`.
 * The format is `spec_version: 6` (format 5 plus these files: nothing moves but the legacy files rewritten as read).
 * Pure: no I/O, the sync writes what `emit` returns and reads back with `parse`.
 */
import { stringify } from "yaml";
import { z } from "zod";
import { FUNCTIONAL_WHY_MAX } from "./functional.ts";
import { structIssue } from "./issue.ts";
import { splitFrontMatter } from "./parse/frontmatter.ts";
import { loadYaml, tooLarge } from "./parse/yaml.ts";
import { type EntityParse, parseWithSchema, rawId } from "./parse/zod-issues.ts";
import type { Issue } from "./types.ts";

/** The format the engine's deliverables are written in. */
export const DELIVERABLE_FORMAT = 6;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** An item's identifier: lower case, digits, `-` and `_` (`rendez_vous`, `rendez-vous`), as its file is named. */
export const ITEM_ID = /^[a-z0-9][a-z0-9_-]{0,62}$/;

/** A text on one line, at most `max` characters. */
export const oneLine = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !/[\p{Cc}\u2028\u2029]/u.test(value), "must stay on one line");
/** A text on one line that is not empty. */
export const label = (max: number) => oneLine(max).pipe(z.string().trim().min(1));
/** A text of several lines: line ends as `\n`, no blank line around, what the file gives back. */
export const prose = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.replace(/\r\n?/g, "\n").replace(/^\n+|\s+$/g, ""));

/** The slug of a free label (`Réservations` gives `reservations`), for a legacy zone read as a group. */
export const slugOfLabel = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");

/** The group an item is in (a section's group, in `<root>/groups.yaml`); left out in a flat section. */
export const ITEM_GROUP = { group: z.string().max(80).regex(SLUG).optional() } as const;

/**
 * The review envelope every item carries, as `FunctionalFeatureSchema` has it: who proposed it (Koklo), whether a
 * person still has to review it, how it was reviewed, why Koklo proposed it, and the version it was added in.
 */
export const ITEM_ENVELOPE = {
  proposedBy: z.literal("koklo").optional(),
  toReview: z.literal(true).optional(),
  reviewed: z.enum(["accepted", "modified"]).optional(),
  proposedWhy: label(FUNCTIONAL_WHY_MAX).optional(),
  /** The version it was added in, `0.1.0` (written `v0.1.0`). */
  addedIn: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/)
    .optional(),
} as const;

/** A group of a section: its place is its rank in the file. */
export const DeliverableGroupSchema = z.strictObject({
  id: z.string().max(80).regex(SLUG),
  title: label(120),
  description: oneLine(500).default(""),
});
export type DeliverableGroup = z.output<typeof DeliverableGroupSchema>;

/** A section's identifier, a key of `groups.yaml`: lower case words joined by `-` (`tables`, `api`). */
export const SECTION_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** `<root>/groups.yaml`: the ordered groups of each section that has some, keyed by section. */
export const DeliverableGroupsSchema = z
  .record(z.string().regex(SECTION_ID), z.array(DeliverableGroupSchema).max(200))
  .superRefine((sections, ctx) => {
    for (const [section, groups] of Object.entries(sections)) {
      const ids = groups.map((group) => group.id);
      const twice = ids.find((id, index) => ids.indexOf(id) !== index);
      if (twice !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: [section],
          message: `the group ${twice} is listed twice`,
        });
      }
    }
  });
export type DeliverableGroups = z.output<typeof DeliverableGroupsSchema>;

/** `<root>/summary.yaml`: what the client reads of the deliverable, in plain words (KO-1307). */
export const DeliverableSummarySchema = z.strictObject({
  lead: label(600),
  points: z
    .array(z.strictObject({ title: label(120), text: label(600) }))
    .min(1)
    .max(6),
  /** Who wrote it last: `koklo`, or the name of the person who edited it. */
  writtenBy: label(120),
  /** When, as an ISO instant. */
  at: z.iso.datetime({ offset: true }),
});
export type DeliverableSummary = z.output<typeof DeliverableSummarySchema>;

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

/** The keys of an object schema in their declared order, to write a file the same way whatever the data's order. */
function shapeKeys(schema: z.ZodType): readonly string[] | undefined {
  const shape = (schema as { shape?: Record<string, unknown> }).shape;
  return shape === undefined ? undefined : Object.keys(shape);
}

function ordered(value: Record<string, unknown>, keys: readonly string[] | undefined) {
  if (keys === undefined) return value;
  const out: Record<string, unknown> = {};
  for (const key of keys) if (value[key] !== undefined) out[key] = value[key];
  for (const [key, item] of Object.entries(value)) if (!(key in out)) out[key] = item;
  return out;
}

const yamlOf = (value: unknown): string =>
  stringify(rekey(value, snake), { lineWidth: 0, aliasDuplicateObjects: false });

/** A Markdown item (an ADR): some of its fields are the body's sections instead of front matter. */
export interface MarkdownLayout {
  /** The field written as each `## <heading>` section, in this order. */
  readonly sections: Readonly<Record<string, string>>;
  /** The document's `# ` title line. */
  readonly title: (data: Record<string, unknown>) => string;
}

/** A parsed item file: its key, its data, and whether it was read from an older format (rewritten at next commit). */
export type ItemParse<T> =
  | { readonly ok: true; readonly key: string; readonly value: T; readonly legacy: boolean }
  | { readonly ok: false; readonly issues: readonly Issue[] };

export interface ItemFormatDefinition<S extends z.ZodType> {
  /** `<module>.<item>`, e.g. `data.table`. */
  readonly kind: string;
  /**
   * The file, relative to the spec's root: `{key}` stands for the item's key (`data/tables/{key}.yaml`). Without it, the
   * kind has one element per project, under the key `single`.
   */
  readonly path: string;
  readonly schema: S;
  /** The pattern of a key, for `{key}` (default: an item identifier). */
  readonly key?: RegExp;
  /** The key of the one element of a kind whose path has no `{key}`. */
  readonly single?: string;
  /** Planned for a version like a feature (`planned_for`, `PLANNABLE_KINDS`). */
  readonly plannable?: boolean;
  /** A Markdown file (the path ends in `.md`): front matter, then these fields as sections. */
  readonly markdown?: MarkdownLayout;
  /**
   * Reads a legacy file at the same path (French keys) into this kind's data, before the schema checks it; undefined
   * when the file is not of that older format either. Such a file is rewritten in the current format at next commit.
   */
  readonly legacy?: (raw: unknown, path: string) => unknown;
}

/** An item kind's file format: where its files are, and their pure emit and parse. */
export interface ItemFormat<T> {
  readonly kind: string;
  readonly format: number;
  readonly plannable: boolean;
  /** The key of an element, from its data. */
  keyOf(data: T): string;
  /** The file of the element of this key. */
  pathOf(key: string): string;
  /** The key a file of this kind has, from its path; undefined for a file that is not of this kind. */
  keyOfPath(path: string): string | undefined;
  owns(path: string): boolean;
  /** Checks an entered value and gives its normalized form. */
  validate(data: unknown): EntityParse<T>;
  /** The file's content (without `planned_for`, which the sync adds). */
  emit(data: T): string;
  parse(path: string, content: string): ItemParse<T>;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const mappingExpected = (path: string): Issue =>
  structIssue("STRUCT_SCHEMA_VIOLATION", path, "A YAML mapping is expected.");

/** The raw mapping of a YAML file, or of a Markdown file's front matter and sections. */
function rawOf(
  path: string,
  content: string,
  markdown: MarkdownLayout | undefined,
): { ok: true; raw: Record<string, unknown> } | { ok: false; issues: Issue[] } {
  const big = tooLarge(path, content);
  if (big) return { ok: false, issues: [big] };
  let yamlText = content;
  const sections: Record<string, string> = {};
  if (markdown) {
    const parts = splitFrontMatter(content);
    if (!parts) {
      const message = "Missing or unterminated YAML front matter (`---` lines expected).";
      return { ok: false, issues: [structIssue("STRUCT_FRONT_MATTER_MISSING", path, message)] };
    }
    yamlText = parts.front;
    const byHeading = new Map(Object.entries(markdown.sections).map(([field, h]) => [h, field]));
    let current: string | undefined;
    const lines: Record<string, string[]> = {};
    for (const line of parts.body) {
      const heading = /^## (.+?)\s*$/.exec(line)?.[1];
      if (heading !== undefined && byHeading.has(heading)) {
        current = byHeading.get(heading);
        if (current !== undefined) lines[current] = [];
        continue;
      }
      if (current !== undefined) lines[current]?.push(line);
    }
    for (const [field, text] of Object.entries(lines)) {
      sections[field] = text.join("\n").replace(/^\n+|\s+$/g, "");
    }
  }
  const loaded = loadYaml(path, yamlText);
  if (!loaded.ok) return loaded;
  const data = loaded.data ?? (markdown ? {} : null);
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, issues: [mappingExpected(path)] };
  }
  const { planned_for: _planned, ...raw } = data as Record<string, unknown>;
  return { ok: true, raw: { ...raw, ...sections } };
}

/** `added_in: v0.1.0` in the file, `addedIn: "0.1.0"` in the data. */
const fromFile = (raw: Record<string, unknown>): Record<string, unknown> => {
  const data = rekey(raw, camel) as Record<string, unknown>;
  return typeof data.addedIn === "string"
    ? { ...data, addedIn: data.addedIn.replace(/^v/, "") }
    : data;
};

/**
 * Declares an item kind's file (KO-1301): its path, its schema and its pure YAML emit and parse. The sync makes a codec of
 * it (`deliverableCodec`), synced only while its module is on.
 */
export function defineItemFormat<S extends z.ZodType>(
  definition: ItemFormatDefinition<S>,
): ItemFormat<z.output<S>> {
  type T = z.output<S>;
  const { kind, path, schema, markdown } = definition;
  const keyed = path.includes("{key}");
  if (!keyed && definition.single === undefined) {
    throw new Error(`${kind}: a path without {key} needs the key of its single element`);
  }
  const keyPattern = definition.key ?? ITEM_ID;
  const [before, after] = keyed ? path.split("{key}") : [path, ""];
  const pathPattern = keyed
    ? new RegExp(
        `^${escapeRegExp(before ?? "")}(${keyPattern.source.replace(/^\^|\$$/g, "")})${escapeRegExp(after ?? "")}$`,
      )
    : new RegExp(`^${escapeRegExp(path)}$`);
  const keys = shapeKeys(schema);
  const keyOf = (data: T): string =>
    keyed ? String((data as { id?: unknown }).id) : (definition.single as string);
  const keyOfPath = (file: string): string | undefined => {
    const found = pathPattern.exec(file);
    if (!found) return undefined;
    return keyed ? found[1] : definition.single;
  };

  const validate = (data: unknown): EntityParse<T> =>
    parseWithSchema(schema, path, data, rawId(data));

  const emit = (data: T): string => {
    const value = ordered(schema.parse(data) as Record<string, unknown>, keys);
    if (typeof value.addedIn === "string") value.addedIn = `v${value.addedIn}`;
    if (!markdown) return yamlOf(value);
    const front: Record<string, unknown> = { ...value };
    for (const field of Object.keys(markdown.sections)) delete front[field];
    const body = Object.entries(markdown.sections)
      .map(([field, heading]) => {
        const text = typeof value[field] === "string" ? (value[field] as string) : "";
        return `## ${heading}\n${text === "" ? "" : `\n${text}\n`}`;
      })
      .join("\n");
    return `---\n${yamlOf(front)}---\n\n# ${markdown.title(value)}\n\n${body}`;
  };

  const parse = (file: string, content: string): ItemParse<T> => {
    const key = keyOfPath(file);
    if (key === undefined) {
      const message = `${file} is not a file of ${kind}.`;
      return { ok: false, issues: [structIssue("STRUCT_SCHEMA_VIOLATION", file, message)] };
    }
    const read = rawOf(file, content, markdown);
    if (!read.ok) return read;
    const current = parseWithSchema(schema, file, fromFile(read.raw), rawId(read.raw));
    let legacy = false;
    let parsed = current;
    if (!current.ok && definition.legacy) {
      const older = definition.legacy(read.raw, file);
      if (older !== undefined) {
        const migrated = parseWithSchema(schema, file, older, rawId(older));
        if (migrated.ok) {
          parsed = migrated;
          legacy = true;
        }
      }
    }
    if (!parsed.ok) return parsed;
    // The file's name is its key: `a.yaml` saying it is `b` would shadow another item.
    if (keyOf(parsed.value) !== key) {
      const message = `${file}: the item ${keyOf(parsed.value)} does not match the file name.`;
      return { ok: false, issues: [structIssue("STRUCT_SCHEMA_VIOLATION", file, message)] };
    }
    return { ok: true, key, value: parsed.value, legacy };
  };

  return {
    kind,
    format: DELIVERABLE_FORMAT,
    plannable: definition.plannable === true,
    keyOf,
    pathOf: (key) => (keyed ? `${before}${key}${after}` : path),
    keyOfPath,
    owns: (file) => pathPattern.test(file),
    validate,
    emit,
    parse,
  };
}

/** A deliverable's groups file, `<root>/groups.yaml` (kind `<module>.group`, one element keyed `groups`). */
export const groupsFormat = (module: string, root: string) =>
  defineItemFormat({
    kind: `${module}.group`,
    path: `${root}/groups.yaml`,
    single: "groups",
    schema: DeliverableGroupsSchema,
  });

/** A deliverable's summary for its client, `<root>/summary.yaml` (kind `<module>.summary`, keyed `summary`). */
export const summaryFormat = (module: string, root: string) =>
  defineItemFormat({
    kind: `${module}.summary`,
    path: `${root}/summary.yaml`,
    single: "summary",
    schema: DeliverableSummarySchema,
  });
