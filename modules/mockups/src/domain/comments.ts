/**
 * The words the client pins on a screen's mockup and the team's answers (KO-809), pure: how the rows of
 * `mockups_comments` become numbered threads, and which of them follow the current revision. A word is pinned on a
 * revision, a support, and an element (`data-k`) or a point. On a new revision, a word pinned on an element still drawn
 * on that support follows it; a word on an element gone, or on a point (a point means nothing on another drawing), stays
 * on its revision and is listed `Sur une version précédente`.
 */
import type { SupportId } from "./screens.ts";

/** A row of `mockups_comments` as this file reads it. */
export interface CommentRow {
  readonly id: string;
  readonly revision: number;
  readonly kind: string;
  readonly support: string | null;
  readonly elementKey: string | null;
  readonly point: { readonly x: number; readonly y: number } | null;
  readonly authorId: string | null;
  readonly text: string;
  readonly parentId: string | null;
  readonly resolvedAt: Date | null;
  readonly resolvedBy: string | null;
  readonly createdAt: Date;
}

export interface Thread {
  readonly root: CommentRow;
  /** Its number on the screen ("point 1"): the pinned words in the order they were written, over every revision. */
  readonly number: number;
  /** Whether it shows on the current revision: pinned on it, or on an element the current revision still draws. */
  readonly current: boolean;
  /** The answers, oldest first. */
  readonly replies: readonly CommentRow[];
}

const byTime = (a: CommentRow, b: CommentRow) =>
  a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);

const escapeKey = (key: string) =>
  key
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whether a sanitized document draws an element with this `data-k`. The sanitizer writes every attribute back quoted
 * (parse5), so the attribute reads `data-k="cta"` whatever the agent wrote.
 */
export function holdsKey(html: string, key: string): boolean {
  return new RegExp(`\\sdata-k="${escapeKey(key)}"`).test(html);
}

/**
 * The screen's threads: each pinned word (kind `word`, no parent) with its answers, numbered in the order they were
 * written, and whether it shows on the current revision (`documents`: the current revision's HTML per support). Change
 * requests (kind `change`) are not threads; an answer whose word is gone is left out.
 */
export function threadsOf(
  rows: readonly CommentRow[],
  revision: number | null,
  documents: ReadonlyMap<SupportId, string>,
): Thread[] {
  const words = rows.filter((row) => row.kind === "word");
  const roots = words.filter((row) => row.parentId === null).sort(byTime);
  return roots.map((root, index) => {
    const html = root.support ? documents.get(root.support as SupportId) : undefined;
    const current =
      revision !== null &&
      (root.revision === revision ||
        (root.revision < revision &&
          root.elementKey !== null &&
          html !== undefined &&
          holdsKey(html, root.elementKey)));
    return {
      root,
      number: index + 1,
      current,
      replies: words.filter((row) => row.parentId === root.id).sort(byTime),
    };
  });
}
