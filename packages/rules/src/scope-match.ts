const WILDCARD = "*";
const ANY_DEPTH = "**";

const segmentsOf = (path: string): string[] => path.split("/").filter((s) => s !== "" && s !== ".");

/** Normalizes a relative path; `undefined` if invalid (`..`, absolute, `\`, null byte). */
export const normalizePath = (path: string): string | undefined => {
  if (path.includes("\\") || path.includes("\0") || path.startsWith("/")) return undefined;
  const segments = segmentsOf(path);
  if (segments.includes("..")) return undefined;
  return segments.length === 0 ? "." : segments.join("/");
};

/** Valid pattern: relative, without a `..` segment, not empty. */
export const isValidPattern = (pattern: string): boolean =>
  pattern !== "" && normalizePath(pattern) !== undefined;

/** `*` wildcard in a single segment (two-pointer algorithm, without a regular expression). */
const matchSegment = (pattern: string, text: string): boolean => {
  let p = 0;
  let t = 0;
  let star = -1;
  let resume = 0;
  while (t < text.length) {
    if (p < pattern.length && pattern[p] === WILDCARD) {
      star = p++;
      resume = t;
    } else if (p < pattern.length && pattern[p] === text[t]) {
      p++;
      t++;
    } else if (star >= 0) {
      p = star + 1;
      t = ++resume;
    } else {
      return false;
    }
  }
  while (pattern[p] === WILDCARD) p++;
  return p === pattern.length;
};

/** Segment-by-segment matching; `**` absorbs 0..n segments. Iterative dynamic
 *  programming (no recursion: a very deep path cannot overflow the stack). */
const matchSegments = (pattern: readonly string[], path: readonly string[]): boolean => {
  const n = path.length;
  let next = Array.from({ length: n + 1 }, (_, j) => j === n);
  for (let i = pattern.length - 1; i >= 0; i--) {
    const segment = pattern[i] as string;
    const current: boolean[] = new Array(n + 1).fill(false);
    for (let j = n; j >= 0; j--) {
      current[j] =
        segment === ANY_DEPTH
          ? (next[j] as boolean) || (j < n && (current[j + 1] as boolean))
          : j < n && (next[j + 1] as boolean) && matchSegment(segment, path[j] as string);
    }
    next = current;
  }
  return next[0] as boolean;
};

/** Minimal pattern (D6): `*` in a segment, segment `**` = 0..n segments, the rest literal,
 *  case-sensitive, dotfiles included, neither `?` nor `[]`; without a wildcard the pattern covers the path
 *  and its descendants. Invalid pattern or path: never a match. */
export const matchesPath = (pattern: string, path: string): boolean => {
  const normalizedPattern = pattern === "" ? undefined : normalizePath(pattern);
  const normalizedPath = normalizePath(path);
  if (normalizedPattern === undefined || normalizedPath === undefined) return false;
  const patternSegments = segmentsOf(normalizedPattern);
  const pathSegments = segmentsOf(normalizedPath);
  if (pattern.includes(WILDCARD)) return matchSegments(patternSegments, pathSegments);
  return patternSegments.every((segment, index) => segment === pathSegments[index]);
};

/** `true` if at least one pattern matches; independent of the order of patterns. */
export const matchesAny = (patterns: readonly string[], path: string): boolean =>
  patterns.some((pattern) => matchesPath(pattern, path));
