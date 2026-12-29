import { z } from "zod";
import { structIssue } from "../issue.ts";
import { loadYaml, tooLarge } from "./yaml.ts";
import { type EntityParse, parseWithSchema } from "./zod-issues.ts";

const NUMBER = /^(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2}$/;
const SHA256 = /^[0-9a-f]{64}$/;

/**
 * `versions/vX.Y.Z/content.yaml` (ADR 0003, KO-606), as Koklo holds it: what the client signed. The commit tagged
 * `spec-vX.Y.Z` also holds elements planned for later; this file says which ones belong to the version, each with its
 * fingerprint, and the fingerprint the signature is bound to. Numbers without their `v`.
 */
export const VersionContentSchema = z.strictObject({
  version: z.string().regex(NUMBER),
  /** SHA-256 over the elements' fingerprints: the signature is bound to it. */
  fingerprint: z.string().regex(SHA256),
  /** The client's name when she signed. */
  signedBy: z.string().max(200),
  /** ISO 8601 instant of the signature. */
  signedAt: z.iso.datetime(),
  elements: z
    .array(
      z.strictObject({
        kind: z.string().min(1).max(80),
        id: z.string().min(1).max(200),
        fingerprint: z.string().regex(SHA256),
      }),
    )
    .max(100_000),
});
export type VersionContent = z.infer<typeof VersionContentSchema>;

/** Reads `versions/vX.Y.Z/content.yaml`; never throws. */
export function parseVersionContentYaml(
  path: string,
  content: string,
): EntityParse<VersionContent> {
  const big = tooLarge(path, content);
  if (big) return { ok: false, issues: [big] };
  const loaded = loadYaml(path, content);
  if (!loaded.ok) return loaded;
  const raw = loaded.data as Record<string, unknown> | null;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return {
      ok: false,
      issues: [structIssue("STRUCT_SCHEMA_VIOLATION", path, "A version's content is a mapping.")],
    };
  }
  const version = typeof raw.version === "string" ? raw.version.replace(/^v/, "") : raw.version;
  return parseWithSchema(
    VersionContentSchema,
    path,
    {
      version,
      fingerprint: raw.fingerprint,
      signedBy: raw.signed_by,
      signedAt: raw.signed_at,
      elements: raw.elements,
    },
    typeof version === "string" ? version : undefined,
  );
}
