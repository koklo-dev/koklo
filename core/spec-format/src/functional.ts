/**
 * The Functional spec written in Koklo (KO-403): groups and features, each with its acceptance criteria. One file per
 * group (`functional/<group>/_group.md`) and one per feature (`functional/<group>/F-001-<slug>.md`), YAML front matter
 * for the fields and the description as the body. It is independent of the legacy French feature format.
 */
import { stringify } from "yaml";
import { z } from "zod";
import { structIssue } from "./issue.ts";
import { splitFrontMatter } from "./parse/frontmatter.ts";
import { loadYaml, tooLarge } from "./parse/yaml.ts";
import { type EntityParse, parseWithSchema, rawId } from "./parse/zod-issues.ts";

/** The longest reason Koklo may give for a proposal (KO-503). */
export const FUNCTIONAL_WHY_MAX = 600;

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const oneLine = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => !/[\p{Cc}\u2028\u2029]/u.test(value), "must stay on one line");
/** Line ends as `\n`, no blank line around: what the file gives back. */
const prose = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.replace(/\r\n?/g, "\n").replace(/^\n+|\s+$/g, ""));

export const FunctionalGroupSchema = z.strictObject({
  /** The group's folder. */
  id: z.string().max(80).regex(SLUG),
  title: oneLine(120).pipe(z.string().min(1)),
  description: oneLine(500),
  /** Where it stands in the list of groups. */
  position: z.number().int().min(1),
});
export type FunctionalGroup = z.infer<typeof FunctionalGroupSchema>;

export const FunctionalCriterionSchema = z.strictObject({
  id: z.string().regex(/^C[1-9]\d{0,3}$/),
  text: oneLine(1000).pipe(z.string().min(1)),
});

export const FunctionalFeatureSchema = z.strictObject({
  id: z.string().regex(/^F-\d{3,6}$/),
  group: z.string().max(80).regex(SLUG),
  title: oneLine(200).pipe(z.string().min(1)),
  summary: oneLine(500),
  description: prose(20_000),
  criteria: z
    .array(FunctionalCriterionSchema)
    .max(100)
    .refine(
      (criteria) => new Set(criteria.map((item) => item.id)).size === criteria.length,
      "two criteria have the same number",
    ),
  /** The lowest number a new criterion may take, kept once the highest ones were removed: none is given twice. */
  nextCriterion: z.number().int().min(2).max(10_000).optional(),
  /** The version the feature was added in, `0.1.0`. */
  addedIn: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/)
    .optional(),
  /** The idea page it comes from, and the published version of the idea. */
  source: z
    .strictObject({ page: z.string().max(40).regex(SLUG), version: z.number().int().min(1) })
    .optional(),
  /** Who proposed it, when nobody wrote it (KO-405). Kept once the person keeps it. */
  proposedBy: z.literal("koklo").optional(),
  /** Proposed and not yet kept or set aside by a person. */
  toReview: z.literal(true).optional(),
  /**
   * How a person reviewed what Koklo proposed (KO-502): accepted as it was, or modified. A proposal kept before this
   * field existed has none and counts as accepted.
   */
  reviewed: z.enum(["accepted", "modified"]).optional(),
  /** Why Koklo proposed it (KO-503): one or two sentences, quoting the idea when it can. None on older proposals. */
  proposedWhy: oneLine(FUNCTIONAL_WHY_MAX).pipe(z.string().min(1)).optional(),
});
export type FunctionalFeature = z.infer<typeof FunctionalFeatureSchema>;

const frontMatter = (fields: object): string => `---\n${stringify(fields, { lineWidth: 0 })}---\n`;

const body = (title: string, text: string): string =>
  `# ${title}\n${text === "" ? "" : `\n${text}\n`}`;

export function emitFunctionalGroup({ id, title, position, description }: FunctionalGroup): string {
  return frontMatter({ id, title, position }) + body(title, description);
}

export function emitFunctionalFeature(feature: FunctionalFeature): string {
  const { id, title, summary, criteria, nextCriterion, addedIn, source, description } = feature;
  const { proposedBy, toReview, reviewed, proposedWhy } = feature;
  return (
    frontMatter({
      id,
      title,
      summary,
      ...(addedIn === undefined ? {} : { added_in: `v${addedIn}` }),
      ...(source === undefined ? {} : { source: { page: source.page, version: source.version } }),
      ...(proposedBy === undefined ? {} : { proposed_by: proposedBy }),
      ...(toReview === undefined ? {} : { to_review: toReview }),
      ...(reviewed === undefined ? {} : { reviewed }),
      ...(proposedWhy === undefined ? {} : { proposed_why: proposedWhy }),
      criteria: criteria.map((item) => ({ id: item.id, text: item.text })),
      ...(nextCriterion === undefined ? {} : { next_criterion: nextCriterion }),
    }) + body(`${id} · ${title}`, description)
  );
}

/** The front matter and the body without its heading; the folder of the file names the group. */
function read(path: string, content: string) {
  const big = tooLarge(path, content);
  if (big) return { ok: false as const, issues: [big] };
  const parts = splitFrontMatter(content);
  if (!parts) {
    const message = "Missing or unterminated YAML front matter (`---` lines expected).";
    return {
      ok: false as const,
      issues: [structIssue("STRUCT_FRONT_MATTER_MISSING", path, message)],
    };
  }
  const front = loadYaml(path, parts.front);
  if (!front.ok) return front;
  const lines = [...parts.body];
  if (lines[0]?.startsWith("# ")) lines.shift();
  return {
    ok: true as const,
    raw: (front.data ?? {}) as Record<string, unknown>,
    text: lines.join("\n").replace(/^\n+|\s+$/g, ""),
    folder: path.split("/").at(-2) ?? "",
  };
}

export function parseFunctionalGroup(path: string, content: string): EntityParse<FunctionalGroup> {
  const file = read(path, content);
  if (!file.ok) return file;
  const { raw, text, folder } = file;
  // The folder is the group's id, whatever the file says.
  const data = { ...raw, id: folder, description: text };
  return parseWithSchema(FunctionalGroupSchema, path, data, rawId(data));
}

export function parseFunctionalFeature(
  path: string,
  content: string,
): EntityParse<FunctionalFeature> {
  const file = read(path, content);
  if (!file.ok) return file;
  const { raw, text, folder } = file;
  const {
    added_in: added,
    next_criterion: next,
    proposed_by: proposedBy,
    to_review: toReview,
    proposed_why: proposedWhy,
    ...rest
  } = raw;
  const data = {
    summary: "",
    criteria: [],
    ...rest,
    ...(next === undefined ? {} : { nextCriterion: next }),
    ...(proposedBy === undefined ? {} : { proposedBy }),
    ...(toReview === undefined ? {} : { toReview }),
    ...(proposedWhy === undefined ? {} : { proposedWhy }),
    ...(typeof added === "string" ? { addedIn: added.replace(/^v/, "") } : {}),
    group: folder,
    description: text,
  };
  return parseWithSchema(FunctionalFeatureSchema, path, data, rawId(data));
}
