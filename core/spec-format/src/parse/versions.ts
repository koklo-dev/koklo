import { z } from "zod";
import { structIssue } from "../issue.ts";
import { loadYaml, tooLarge } from "./yaml.ts";
import { type EntityParse, parseWithSchema } from "./zod-issues.ts";

const NUMBER = /^(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2}$/;

/** `versions.yaml` as Koklo holds it; numbers without their `v`. */
export const VersionsFileSchema = z.strictObject({
  versions: z
    .array(
      z.strictObject({
        number: z.string().regex(NUMBER),
        title: z.string().max(120),
        goal: z.string().max(500),
        state: z.enum([
          "ideas",
          "framing",
          "with_client",
          "changes_requested",
          "validated",
          "construction",
          "acceptance",
          "delivered",
        ]),
        /** When the client signed it (ISO 8601 instant, KO-606); absent while unsigned. */
        signedAt: z.iso.datetime().optional(),
        /** The tag Koklo set on the spec repository once it signed (`spec-v0.1.0`, ADR 0002); absent until then. */
        tag: z
          .string()
          .regex(/^spec-v\d+\.\d+\.\d+$/)
          .optional(),
      }),
    )
    .max(1000),
});
export type VersionsFile = z.infer<typeof VersionsFileSchema>;

/** Reads `versions.yaml`; never throws. */
export function parseVersionsYaml(path: string, content: string): EntityParse<VersionsFile> {
  const big = tooLarge(path, content);
  if (big) return { ok: false, issues: [big] };
  const loaded = loadYaml(path, content);
  if (!loaded.ok) return loaded;
  const raw = loaded.data as { versions?: unknown } | null;
  if (typeof raw !== "object" || raw === null || !Array.isArray(raw.versions)) {
    return {
      ok: false,
      issues: [structIssue("STRUCT_SCHEMA_VIOLATION", path, "A list of versions is expected.")],
    };
  }
  const versions = raw.versions.map((version: Record<string, unknown>) => {
    const { signed_at: signedAt, ...rest } = version ?? {};
    return {
      ...rest,
      number: typeof version?.number === "string" ? version.number.replace(/^v/, "") : undefined,
      ...(signedAt === undefined ? {} : { signedAt }),
    };
  });
  return parseWithSchema(VersionsFileSchema, path, { ...raw, versions }, undefined);
}
