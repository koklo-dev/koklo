/**
 * A mockup follows its screen's versions (KO-810, ADR 0003), pure. A screen's mockup (`design/mockups/S-14.yaml`, key
 * `S-14`) is the one of the screen's own version; once that version is locked (the client signed it, or its Design is
 * frozen), the screen drawn again is a change for a later version, and its mockup is a mockup of its own, kept in that
 * version's folder (`design/mockups/v0.2.0/S-14.yaml`, key `v0.2.0/S-14`, with `evolution: 0.2.0`), its documents beside
 * it (`design/mockups/v0.2.0/S-14/phone.html`). A version holds the mockup drawn for the highest version not above it,
 * else the screen's own: what `resolveVersion` does for the other elements.
 */

/** A version of the project, lowest first, as the Kit gives them (`0.1.0`). */
export interface MockupVersionLine {
  readonly number: string;
}

/** The key of a screen's mockup at a version: `S-14`, or `v0.2.0/S-14` for the change drawn for v0.2.0. */
export const mockupKeyOf = (screen: string, evolution?: string | null): string =>
  evolution ? `v${evolution}/${screen}` : screen;

/** A document's key: `S-14/phone`, or `v0.2.0/S-14/phone`. */
export const versionedDocumentKeyOf = (
  screen: string,
  support: string,
  evolution?: string | null,
): string => `${mockupKeyOf(screen, evolution)}/${support}`;

const EVOLUTION_KEY = /^v(\d+\.\d+\.\d+)\/(S-\d{2,4})$/;

/** What a mockup's key says: its screen and the version it is drawn for (null: the screen's own). */
export function keyParts(key: string): { screen: string; evolution: string | null } {
  const match = EVOLUTION_KEY.exec(key);
  return match
    ? { screen: match[2] as string, evolution: match[1] as string }
    : { screen: key, evolution: null };
}

/**
 * The version whose mockup of a screen a version holds: among the versions mockups are drawn for (`drawnFor`, the
 * screen's changes), the highest not above `at`; null for the screen's own mockup. A version the project no longer
 * has (deleted, renumbered) is not read. Without `at`, the screen's own.
 */
export function mockupVersionAt(
  versions: readonly MockupVersionLine[],
  drawnFor: readonly string[],
  at: string | null | undefined,
): string | null {
  if (!at) return null;
  const rank = versions.findIndex((version) => version.number === at);
  if (rank === -1) return null;
  let found: { number: string; rank: number } | null = null;
  for (const number of drawnFor) {
    const own = versions.findIndex((version) => version.number === number);
    if (own === -1 || own > rank) continue;
    if (!found || own > found.rank) found = { number, rank: own };
  }
  return found?.number ?? null;
}

/** The versions a screen's mockup is drawn for, from every mockup key the spec holds. */
export function drawnForOf(keys: readonly string[], screen: string): string[] {
  return keys.flatMap((key) => {
    const parts = keyParts(key);
    return parts.screen === screen && parts.evolution ? [parts.evolution] : [];
  });
}
