/**
 * Pure rules of what the client reads of a version handed to her after a signed one (KO-608, ADR 0003): the fingerprint
 * a feature's validation is bound to, the line that tells her what a change does, and the order of the cards.
 */
import type { Feature } from "./spec.ts";

type Printed = Pick<Feature, "group" | "title" | "summary" | "description" | "criteria">;

/**
 * What a feature's validation is bound to: its group, title, summary, description and criteria (by number, in number
 * order), as the version diff compares them (`diffFeatures`). Unchanged from one version to the next, it keeps her
 * validation; any change asks for it again.
 */
export const contentKeyOf = (feature: Printed): string =>
  JSON.stringify([
    feature.group,
    feature.title,
    feature.summary,
    feature.description,
    [...feature.criteria]
      .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }))
      .map((criterion) => [criterion.id, criterion.text]),
  ]);

/** The SHA-256 of `contentKeyOf`, in hexadecimal: the fingerprint of a feature's content in a version. */
export async function fingerprintOf(feature: Printed): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(contentKeyOf(feature)),
  );
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * The sentence of a change in her words. A new feature says its summary (its first criterion when it has none). A
 * modified one shows the new text: its new summary, else the first criterion added or rewritten, with the words it
 * replaces (`instead`) when it rewrites one; else its summary as it stands.
 */
export function changeTextOf(
  before: Printed | null,
  after: Printed,
): { text: string; instead: string | null } {
  if (!before) return { text: after.summary || after.criteria[0]?.text || "", instead: null };
  if (after.summary !== before.summary && after.summary !== "") {
    return { text: after.summary, instead: before.summary || null };
  }
  const was = new Map(before.criteria.map((criterion) => [criterion.id, criterion.text]));
  const changed = after.criteria.find((criterion) => was.get(criterion.id) !== criterion.text);
  if (changed) return { text: changed.text, instead: was.get(changed.id) ?? null };
  return { text: after.summary, instead: null };
}

/** Where a change stands for her: validated, a change she asked on it waits, or to validate. */
export const CHANGE_STATES = ["to_validate", "validated", "change_requested"] as const;
export type ChangeState = (typeof CHANGE_STATES)[number];

/**
 * The cards in the order she reads them: what waits for her first, then what she validated; new before modified; then
 * as the groups come.
 */
export function byWaitingFirst<
  Card extends { readonly state: ChangeState; readonly kind: "new" | "modified" },
>(cards: readonly Card[]): Card[] {
  const waiting = (card: Card) => (card.state === "validated" ? 1 : 0);
  const kind = (card: Card) => (card.kind === "new" ? 0 : 1);
  return cards
    .map((card, index) => ({ card, index }))
    .sort(
      (a, b) =>
        waiting(a.card) - waiting(b.card) || kind(a.card) - kind(b.card) || a.index - b.index,
    )
    .map(({ card }) => card);
}
