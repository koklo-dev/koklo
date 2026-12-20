import { z } from "zod";
import { structIssue } from "../issue.ts";
import { loadYaml, tooLarge } from "./yaml.ts";
import { type EntityParse, parseWithSchema } from "./zod-issues.ts";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A frozen version of the idea (`idea/versions/<number>.yaml`): the text of each page that went with it. */
export const IdeaVersionSchema = z.strictObject({
  number: z.number().int().min(1).max(9999),
  /** ISO 8601 instant of the publication. */
  publishedAt: z.iso.datetime(),
  pages: z
    .array(
      z.strictObject({
        id: z.string().min(1).max(40).regex(SLUG),
        /** The page's version in the spec when it was frozen. */
        version: z.number().int().min(1),
        contentMd: z.string().min(1).max(50_000),
      }),
    )
    .max(20),
});
export type IdeaVersion = z.infer<typeof IdeaVersionSchema>;

/** Reads `idea/versions/<number>.yaml`; never throws. */
export function parseIdeaVersionYaml(path: string, content: string): EntityParse<IdeaVersion> {
  const big = tooLarge(path, content);
  if (big) return { ok: false, issues: [big] };
  const loaded = loadYaml(path, content);
  if (!loaded.ok) return loaded;
  const raw = (loaded.data ?? {}) as Record<string, unknown>;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      issues: [structIssue("STRUCT_SCHEMA_VIOLATION", path, "An idea version must be a mapping.")],
    };
  }
  const pages = Array.isArray(raw.pages)
    ? raw.pages.map((page: Record<string, unknown>) => ({
        id: page?.id,
        version: page?.version,
        contentMd: page?.contenu,
      }))
    : raw.pages;
  return parseWithSchema(
    IdeaVersionSchema,
    path,
    { number: raw.version, publishedAt: raw.publiee_le, pages },
    typeof raw.version === "number" ? String(raw.version) : undefined,
  );
}
