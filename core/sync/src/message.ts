export type CommitChange = {
  readonly id: number;
  readonly kind: string;
  readonly key: string;
  readonly op: "upsert" | "delete";
  readonly authorName: string;
  readonly authorEmail: string;
};

const TRAILER = /^Koklo-Changes: ([0-9a-f-]{36}):(\d+)-(\d+)$/m;

/** Message d'un commit groupé : un résumé, les éléments touchés, chaque auteur en `Co-authored-by`. */
export function commitMessage(projectId: string, changes: readonly CommitChange[]): string {
  const first = changes[0];
  const last = changes.at(-1);
  if (!first || !last) throw new Error("commit sans modification");
  const keys = [...new Set(changes.map((change) => change.key))];
  const subject =
    keys.length === 1
      ? `spec: ${keys[0]} (${changes.length} modification${changes.length > 1 ? "s" : ""})`
      : `spec: ${keys.length} éléments, ${changes.length} modifications`;
  const body = keys.slice(0, 30).map((key) => `- ${key}`);
  if (keys.length > 30) body.push(`- … et ${keys.length - 30} autres`);
  const authors = new Map(changes.map((change) => [change.authorEmail, change.authorName]));
  const coAuthors = [...authors].map(([email, name]) => `Co-authored-by: ${name} <${email}>`);
  return [
    subject,
    "",
    ...body,
    "",
    `Koklo-Changes: ${projectId}:${first.id}-${last.id}`,
    ...coAuthors,
  ].join("\n");
}

/** Plage de modifications d'un commit écrit par Koklo pour ce projet, ou `undefined`. */
export function changesOfCommit(
  projectId: string,
  message: string,
): { from: number; to: number } | undefined {
  const match = TRAILER.exec(message);
  if (!match || match[1] !== projectId) return undefined;
  return { from: Number(match[2]), to: Number(match[3]) };
}
