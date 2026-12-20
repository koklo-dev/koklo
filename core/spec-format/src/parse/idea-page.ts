import { z } from "zod";
import type { IdeaPageFile } from "../emit/idea.ts";
import { structIssue } from "../issue.ts";
import { splitFrontMatter } from "./frontmatter.ts";
import { loadYaml, tooLarge } from "./yaml.ts";
import { type EntityParse, parseWithSchema, rawId } from "./zod-issues.ts";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:T.*)?$/;
const oneLine = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => !/[\p{Cc}\u2028\u2029]/u.test(value), "must stay on one line");

/** An idea page as the spec element `idea-page` carries it; `id` is the file's slug. */
export const IdeaPageSchema = z.strictObject({
  id: z.string().min(1).max(40).regex(SLUG),
  title: oneLine(120),
  status: z.enum(["empty", "draft", "review", "stable"]),
  required: z.boolean(),
  origin: z.enum(["template", "user", "agent"]),
  updatedAt: z.string().regex(ISO_DATE),
  contributors: z.array(oneLine(120)).max(50),
  contentMd: z.string().max(50_000),
  /** Set aside by the team: the page stays in the spec but does not go with the idea. Absent unless true. */
  dismissed: z.literal(true).optional(),
});
export type IdeaPage = z.infer<typeof IdeaPageSchema>;

/** The file's status words (French, as `emitIdeaPage` writes them) and their codes. */
const STATUS_OF_LABEL: Record<string, IdeaPage["status"]> = {
  vide: "empty",
  brouillon: "draft",
  "a-relire": "review",
  stable: "stable",
};

/** Page in Markdown (`idea/<slug>.md`: YAML front matter, h1 title, content as is). Never an exception. */
export function parseIdeaPageMarkdown(path: string, content: string): EntityParse<IdeaPage> {
  const big = tooLarge(path, content);
  if (big) return { ok: false, issues: [big] };
  const parts = splitFrontMatter(content);
  if (!parts) {
    const message = "Missing or unterminated YAML front matter (`---` lines expected).";
    return { ok: false, issues: [structIssue("STRUCT_FRONT_MATTER_MISSING", path, message)] };
  }
  const front = loadYaml(path, parts.front);
  if (!front.ok) return front;
  const raw = (front.data ?? {}) as Record<string, unknown>;
  const id = rawId(raw);
  const body = [...parts.body];
  if (body[0]?.startsWith("# ")) body.shift();
  if (body[0]?.trim() === "") body.shift();
  const status = typeof raw.statut === "string" ? STATUS_OF_LABEL[raw.statut] : undefined;
  const data = {
    id: raw.id,
    title: raw.titre,
    status,
    required: raw.requise,
    origin: raw.origine,
    updatedAt: raw.mis_a_jour,
    contributors: raw.contributeurs,
    contentMd: body.join("\n"),
    // The file carries `ecartee: true` only for a dismissed page.
    dismissed: raw.ecartee === false ? undefined : raw.ecartee,
  };
  return parseWithSchema(IdeaPageSchema, path, data, id);
}

/** The page as `emitIdeaPage` takes it. */
export const ideaPageFileOf = (page: IdeaPage): IdeaPageFile => ({
  slug: page.id,
  title: page.title,
  status: page.status,
  required: page.required,
  origin: page.origin,
  updatedAt: page.updatedAt,
  contributors: page.contributors,
  contentMd: page.contentMd,
  ...(page.dismissed ? { dismissed: true } : {}),
});
