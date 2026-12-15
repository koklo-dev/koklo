import { createHash } from "node:crypto";

/** SHA of the git blob of a text content: identical to the one GitHub returns for the same file. */
export function blobSha(content: string): string {
  const bytes = Buffer.from(content, "utf8");
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}
