import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The version of Koklo this API serves (`GET /health`, KO-309). release-please keeps `version.txt` at the root of the
 * repository in step with `.release-please-manifest.json`: the release pull request changes both, and the `vX.Y.Z` tag
 * is made from that commit, so the image built for the tag carries its own version and production answers it.
 * `KOKLO_VERSION` overrides the file (a build that is not a release, a test). Without either, the answer is `unknown`
 * rather than a made-up number.
 */
export function releaseVersion(
  env: NodeJS.ProcessEnv = process.env,
  from: string = here(),
): string {
  const given = env.KOKLO_VERSION?.trim();
  if (given) return given;
  for (let folder = from; ; folder = dirname(folder)) {
    const file = join(folder, "version.txt");
    if (existsSync(file)) return readFileSync(file, "utf8").trim() || "unknown";
    if (dirname(folder) === folder) return "unknown";
  }
}

function here(): string {
  return dirname(fileURLToPath(import.meta.url));
}
