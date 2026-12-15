/** Number of hues of a project's tile (`--hue-1..5`). */
export const PROJECT_TILE_HUES = 5;

export type ProjectColorKey = 1 | 2 | 3 | 4 | 5;

export interface ProjectTile {
  initials: string;
  colorKey: ProjectColorKey;
}

const WORD = /[\p{L}\p{N}]+/gu;

/** Initials: first letter of the first two words, in uppercase; a single word gives its first two letters. */
export function projectInitialsOf(name: string): string {
  const words = name.match(WORD) ?? [];
  const letters =
    words.length >= 2
      ? words.slice(0, 2).map((word) => [...word][0] ?? "")
      : [...(words[0] ?? "")].slice(0, 2);
  const initials = letters.join("").toLocaleUpperCase("fr");
  return initials === "" ? "?" : initials;
}

/** Stable hash (32-bit FNV-1a): the same key always gives the same hue, on any machine. */
function stableHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** Tile of a project: initials of the name and hue 1..5 derived from the identifier (never from the name, which can change). */
export function projectTileOf(id: string, name: string): ProjectTile {
  return {
    initials: projectInitialsOf(name),
    colorKey: ((stableHash(id) % PROJECT_TILE_HUES) + 1) as ProjectColorKey,
  };
}
