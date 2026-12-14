import { createHash } from "node:crypto";

/** SHA du blob git d'un contenu texte : identique à celui que GitHub renvoie pour le même fichier. */
export function blobSha(content: string): string {
  const bytes = Buffer.from(content, "utf8");
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}
