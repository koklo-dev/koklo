import type { KitSpecVersion, KitVersionState } from "@koklo/kit";

/**
 * Pure rules of what the client reads of the Functional spec (KO-507): which version she was handed, whether she may
 * still validate it, and where each group stands for her.
 */

/** The states of a version she was never handed, or that the team took back before handing it again. */
const BEFORE_HER: ReadonlySet<KitVersionState> = new Set(["ideas", "framing"]);

/**
 * The version was handed to her and is not back in the agency's framing: she reads what it holds. The platform tells her
 * desktop by the same rule (`handedToClient` of `@koklo/contract`, `versionHanded` of `desktop.get`), so `Ce que fera
 * votre site` shows exactly while this module has a version for her.
 */
export const handedToClient = (version: KitSpecVersion): boolean =>
  Boolean(version.submitted) && !BEFORE_HER.has(version.state ?? "framing");

/**
 * The version she reads: the one waiting for her validation (`with_client`), else the latest one she was handed (signed
 * or sent back with her changes); null while none was. It does not follow the project's current version: after she
 * signed v0.1.0, v0.2.0 in framing is current and she still reads v0.1.0.
 */
export function clientVersionOf(versions: readonly KitSpecVersion[]): KitSpecVersion | null {
  const handed = versions.filter(handedToClient);
  return handed.find((version) => version.state === "with_client") ?? handed.at(-1) ?? null;
}

/** She validates a version only while it waits for her. */
export const validating = (version: KitSpecVersion | null): boolean =>
  version?.state === "with_client";

/**
 * Where a group stands for her: validated once a validation is recorded for the version; else `change_requested` once
 * she asked for a change on it (KO-508), until she validates it; else to validate.
 */
export const CLIENT_GROUP_STATES = ["to_validate", "validated", "change_requested"] as const;
export type ClientGroupState = (typeof CLIENT_GROUP_STATES)[number];

export const clientGroupState = (validated: boolean, changeRequested = false): ClientGroupState =>
  validated ? "validated" : changeRequested ? "change_requested" : "to_validate";

/** Plain numbers of a version (`0.10.0` after `0.9.0`), to tell the versions after hers. */
function compare(a: string, b: string): number {
  const parts = (value: string) => value.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const [left, right] = [parts(a), parts(b)];
  for (let at = 0; at < Math.max(left.length, right.length); at += 1) {
    const diff = (left[at] ?? 0) - (right[at] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * When a feature of the group not in her version comes (`Prévu plus tard`, KO-508): `next` when planned for the first
 * version after hers, `later` when planned for one after that or for no version yet; null when it is not ahead of her
 * (an earlier version), so she is not shown it. She is told no version number (ADR 0003).
 */
export function laterOf(
  plannedFor: string | null,
  hers: string,
  versions: readonly Pick<KitSpecVersion, "number">[],
): "next" | "later" | null {
  if (plannedFor === null) return "later";
  if (compare(plannedFor, hers) <= 0) return null;
  const after = versions
    .map((version) => version.number)
    .filter((number) => compare(number, hers) > 0)
    .sort(compare);
  return after[0] === plannedFor ? "next" : "later";
}

const UNWANTED =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed here
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028\u2029\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Her change request or the team's answer as stored and shown: the text as written, with its line breaks; control
 * characters other than the new line are dropped, and so are the invisible direction and zero-width characters that can
 * reorder or hide what a person reads; the ends are trimmed. It is plain text, shown as plain text.
 */
export function cleanChangeText(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").replace(UNWANTED, "").trim();
}

/** The longest title a feature takes from a change request: what a feature's title allows. */
const REQUEST_TITLE_MAX = 200;

/**
 * The title of a feature planned from a change request on a whole group (KO-607): her first sentence on one line, cut
 * at a word with an ellipsis when longer than a title may be.
 */
export function titleOfRequest(text: string): string {
  const line = cleanChangeText(text).replace(/\s+/g, " ").trim();
  const first = /^(.+?[.!?…])(?:\s|$)/u.exec(line)?.[1] ?? line;
  if (first.length <= REQUEST_TITLE_MAX) return first;
  const cut = first.slice(0, REQUEST_TITLE_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > REQUEST_TITLE_MAX / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * The French `d’` before a vowel or a silent h, `de ` before the rest: "L’équipe d’Atelier Lumière", "de Studio Nord".
 */
export const elisionOf = (name: string): "yes" | "no" =>
  /^[aeiouyhàâäéèêëîïôöùûü]/i.test(name.trim()) ? "yes" : "no";
