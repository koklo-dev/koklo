import { stringify } from "yaml";
import type { VersionContent } from "../parse/version-content.ts";

/**
 * File `versions/vX.Y.Z/content.yaml` (ADR 0003, KO-606): the elements the client signed (kind, id, fingerprint), the
 * global fingerprint, who signed and when. Written by Koklo when the version is signed, never by hand.
 */
export function emitVersionContentYaml(content: VersionContent): string {
  return stringify(
    {
      version: `v${content.version}`,
      fingerprint: content.fingerprint,
      signed_by: content.signedBy,
      signed_at: content.signedAt,
      elements: content.elements.map((element) => ({
        kind: element.kind,
        id: element.id,
        fingerprint: element.fingerprint,
      })),
    },
    { lineWidth: 0 },
  );
}
