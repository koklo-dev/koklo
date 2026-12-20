import { stringify } from "yaml";
import type { IdeaVersion } from "../parse/idea-version.ts";
import { EmitIdeaError } from "./idea.ts";

/** File `idea/versions/<number>.yaml`: the version number, when it was published, and each page's text as frozen. */
export function emitIdeaVersion(version: IdeaVersion): string {
  version.pages.forEach((page, index) => {
    if (page.contentMd.includes("\0")) {
      throw new EmitIdeaError("NUL character not allowed", `/pages/${index}/contentMd`);
    }
  });
  return stringify(
    {
      version: version.number,
      publiee_le: version.publishedAt,
      pages: version.pages.map((page) => ({
        id: page.id,
        version: page.version,
        contenu: page.contentMd,
      })),
    },
    { lineWidth: 0 },
  );
}
