/**
 * Idea space (TK-89): pure rules of the page folder, shared by the API. No I/O.
 * The slug mirrors the worker's `slugOf` (fallback `page`), it is never changed after creation.
 */

export const IDEA_PAGE_LIMIT = 50;
export const IDEA_TRASH_DAYS = 30;
export const IDEA_CONTENT_MAX = 50_000;
export const IDEA_TITLE_MAX = 120;
export const IDEA_SLUG_MAX = 40;
/** Presence: a row seen less than 45 s ago counts as active (decision 5). */
export const IDEA_PRESENCE_TTL_MS = 45_000;

export type IdeaPageStatus = "empty" | "draft" | "review" | "stable";

/** Refused input (title, content): becomes `VALIDATION` on the API side. */
export class InvalidIdeaError extends Error {
  readonly field: string;
  constructor(field: string, message: string) {
    super(message);
    this.name = "InvalidIdeaError";
    this.field = field;
  }
}

export function ideaSlugOf(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, IDEA_SLUG_MAX)
    .replace(/-+$/, "");
  return slug === "" ? "page" : slug;
}

/** First free slug: the slug alone, then `-2`, `-3`… (the base is cut to fit in 40). */
export function uniqueIdeaSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const suffix = `-${n}`;
    const candidate = `${base.slice(0, IDEA_SLUG_MAX - suffix.length).replace(/-+$/, "")}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
}

const isControl = (code: number): boolean => code < 0x20 || code === 0x7f;

/** Lone UTF-16 surrogate: PostgreSQL would refuse the write. */
function hasLoneSurrogate(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

/** Title: one line, without a control character, trimmed, 1 to 120 characters. */
export function normalizeIdeaTitle(raw: string): string {
  const title = raw.trim();
  if (title === "" || title.length > IDEA_TITLE_MAX) {
    throw new InvalidIdeaError("title", `Le titre compte 1 à ${IDEA_TITLE_MAX} caractères.`);
  }
  if (hasLoneSurrogate(title) || [...title].some((char) => isControl(char.charCodeAt(0)))) {
    throw new InvalidIdeaError("title", "Le titre tient sur une seule ligne, sans contrôle.");
  }
  return title;
}

/** Markdown content: 50,000 characters at most, neither NUL nor a lone surrogate. */
export function normalizeIdeaContent(raw: string): string {
  if (raw.length > IDEA_CONTENT_MAX) {
    throw new InvalidIdeaError("contentMd", `Le contenu dépasse ${IDEA_CONTENT_MAX} caractères.`);
  }
  if (raw.includes("\u0000") || hasLoneSurrogate(raw)) {
    throw new InvalidIdeaError("contentMd", "Le contenu contient un caractère interdit.");
  }
  return raw;
}

/** Empty content: empty page; text on an empty page: draft; otherwise the current status stays. */
export function ideaPageStatusAfterSave(
  current: IdeaPageStatus,
  contentMd: string,
): IdeaPageStatus {
  if (contentMd.trim() === "") return "empty";
  return current === "empty" ? "draft" : current;
}

export function isIdeaRestorable(deletedAt: Date, now: Date): boolean {
  return now.getTime() - deletedAt.getTime() <= IDEA_TRASH_DAYS * 86_400_000;
}

/** `requested` is exactly the set of active pages, each once. */
export function isIdeaReorderComplete(
  activeIds: readonly string[],
  requested: readonly string[],
): boolean {
  if (requested.length !== activeIds.length) return false;
  const active = new Set(activeIds);
  const seen = new Set(requested);
  return seen.size === requested.length && requested.every((id) => active.has(id));
}

export function isIdeaPresenceActive(seenAt: Date, now: Date): boolean {
  return now.getTime() - seenAt.getTime() < IDEA_PRESENCE_TTL_MS;
}

/**
 * Frozen versions of the idea (TK-91). The slug `_synthese` is reserved for the Summary (`idea/_synthese.md`): a page
 * slug never contains `_` (`ideaSlugOf`), so no page can carry it.
 */
export const IDEA_SYNTHESIS_SLUG = "_synthese";
export const IDEA_VERSION_MAX = 9999;
/** Label built by the server, never entered: the worker validates it again before setting the tag. */
export const IDEA_VERSION_TAG_PATTERN = /^idea-v[1-9][0-9]{0,3}$/;

export function ideaVersionTag(number: number): string {
  if (!Number.isInteger(number) || number < 1 || number > IDEA_VERSION_MAX) {
    throw new InvalidIdeaError("number", `Le numéro de version va de 1 à ${IDEA_VERSION_MAX}.`);
  }
  return `idea-v${number}`;
}

export const isIdeaVersionTag = (value: unknown): value is string =>
  typeof value === "string" && IDEA_VERSION_TAG_PATTERN.test(value);

export interface FramingPage {
  readonly title: string;
  readonly required: boolean;
  readonly status: IdeaPageStatus;
}

export interface FramingReadiness {
  readonly ready: boolean;
  /** Stable pages among the active pages, and active pages (the Summary is not a page). */
  readonly stable: number;
  readonly total: number;
  /** Current titles of the required pages not stable yet, in folder order. */
  readonly missing: readonly string[];
}

/** Threshold for moving on to framing: all required pages (`required` flag, so stable across renames) are stable. */
export function framingReadiness(pages: readonly FramingPage[]): FramingReadiness {
  const missing = pages
    .filter((page) => page.required && page.status !== "stable")
    .map((page) => page.title);
  return {
    ready: missing.length === 0,
    stable: pages.filter((page) => page.status === "stable").length,
    total: pages.length,
    missing,
  };
}

/** "Périmètre stable", "Utilisateurs et Périmètre stables": the reason shown next to the disabled button. */
export function framingMissingLabel(missing: readonly string[]): string {
  const last = missing.at(-1) ?? "";
  if (missing.length <= 1) return `${last} stable`;
  return `${missing.slice(0, -1).join(", ")} et ${last} stables`;
}

const OPEN_TASK = /^[ \t]*[-*+][ \t]+\[ \](?:[ \t]|$)/;
const FENCE = /^[ \t]*(?:```|~~~)/;

/** Open questions of a page: its unchecked Markdown tasks (`- [ ]`), outside code blocks. */
export function countOpenQuestions(contentMd: string): number {
  let inCode = false;
  let count = 0;
  for (const line of contentMd.split("\n")) {
    if (FENCE.test(line)) inCode = !inCode;
    else if (!inCode && OPEN_TASK.test(line)) count += 1;
  }
  return count;
}

/** True if a page is added, disappears or changes version since the frozen fingerprint (content version per slug). */
export function ideaModifiedSince(
  frozen: Readonly<Record<string, number>>,
  current: Readonly<Record<string, number>>,
): boolean {
  const slugs = new Set([...Object.keys(frozen), ...Object.keys(current)]);
  return [...slugs].some((slug) => frozen[slug] !== current[slug]);
}
