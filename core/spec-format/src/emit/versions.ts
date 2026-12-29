import { stringify } from "yaml";
import type { VersionsFile } from "../parse/versions.ts";

/** File `versions.yaml` at the spec root: the project's versions, by number. Written by Koklo from its database. */
export function emitVersionsYaml(file: VersionsFile): string {
  return stringify(
    {
      versions: file.versions.map((version) => ({
        number: `v${version.number}`,
        title: version.title,
        goal: version.goal,
        state: version.state,
        ...(version.signedAt === undefined ? {} : { signed_at: version.signedAt }),
        ...(version.tag === undefined ? {} : { tag: version.tag }),
      })),
    },
    { lineWidth: 0 },
  );
}
