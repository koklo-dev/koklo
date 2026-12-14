import type { Placement, Placements } from "./window-state.ts";

/**
 * Window positions are remembered per person, in the browser, until the API keeps desktop preferences. The key holds
 * the person's id so two people sharing a computer each find their own desktop.
 */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const PREFIX = "koklo.shell";

export const placementsKey = (personId: string) => `${PREFIX}.windows.${personId}`;
export const fullScreenHintKey = (personId: string) => `${PREFIX}.fullScreenHint.${personId}`;

function isPlacement(value: unknown): value is Placement {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    ["x", "y", "width", "height"].every((key) => Number.isFinite(record[key])) &&
    typeof record.fullScreen === "boolean" &&
    typeof record.minimized === "boolean"
  );
}

/** Reads what was saved, dropping anything malformed: a broken entry never stops the desktop from opening. */
export function loadPlacements(storage: KeyValueStorage | undefined, personId: string): Placements {
  try {
    const raw = storage?.getItem(placementsKey(personId));
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (typeof parsed !== "object" || parsed === null) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, value]) => isPlacement(value)));
  } catch {
    return {};
  }
}

export function savePlacements(
  storage: KeyValueStorage | undefined,
  personId: string,
  placements: Placements,
): void {
  try {
    storage?.setItem(placementsKey(personId), JSON.stringify(placements));
  } catch {
    // Storage full or refused (private mode): positions are simply not remembered.
  }
}

export function readFlag(storage: KeyValueStorage | undefined, key: string): boolean {
  try {
    return storage?.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function writeFlag(storage: KeyValueStorage | undefined, key: string): void {
  try {
    storage?.setItem(key, "1");
  } catch {
    // Same as above: the flag is only a comfort.
  }
}
