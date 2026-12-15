/** Escapes a JSON pointer segment (RFC 6901): `~` then `/`. */
export const escapePointerSegment = (segment: string): string =>
  segment.replaceAll("~", "~0").replaceAll("/", "~1");
