const MAX_BASE_LENGTH = 40;
const FALLBACK = "organisation";

export interface SlugOptions {
  /** Length bound, to leave room for a suffix (default 40). */
  maxLength?: number;
  /** Fallback value if the name gives no usable slug (default `organisation`). */
  fallback?: string;
}

/** ASCII slug `[a-z0-9-]` derived from a name (accents removed), bounded to leave room for a suffix. */
export function slugify(name: string, options: SlugOptions = {}): string {
  const { maxLength = MAX_BASE_LENGTH, fallback = FALLBACK } = options;
  const slug = name
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replaceAll(/-+$/g, "");
  return slug.length >= 2 ? slug : fallback;
}
