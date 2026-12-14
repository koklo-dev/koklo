import type { EntityData } from "./codecs.ts";

/** Égalité de valeurs JSON, indépendante de l'ordre des clés. */
export function sameJson(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b);
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export type MergeResult =
  | { readonly ok: true; readonly data: EntityData | null }
  | { readonly ok: false; readonly fields: readonly string[] };

/**
 * Fusion à trois voies, champ par champ (premier niveau). `null` = élément absent (supprimé ou jamais créé).
 * Un champ changé d'un seul côté prend la valeur de ce côté ; changé des deux côtés vers des valeurs différentes,
 * c'est un conflit. Une suppression d'un côté face à une modification de l'autre est un conflit sur `*`.
 */
export function merge3(
  base: EntityData | null,
  ours: EntityData | null,
  theirs: EntityData | null,
): MergeResult {
  if (sameJson(ours, theirs)) return { ok: true, data: ours };
  if (sameJson(base, ours)) return { ok: true, data: theirs };
  if (sameJson(base, theirs)) return { ok: true, data: ours };
  if (ours === null || theirs === null) return { ok: false, fields: ["*"] };
  const b = base ?? {};
  const merged: EntityData = {};
  const conflicts: string[] = [];
  const keys = new Set([...Object.keys(b), ...Object.keys(ours), ...Object.keys(theirs)]);
  for (const key of [...keys].sort()) {
    const [bv, ov, tv] = [b[key], ours[key], theirs[key]];
    if (sameJson(ov, tv) || sameJson(bv, tv)) {
      if (ov !== undefined) merged[key] = ov;
    } else if (sameJson(bv, ov)) {
      if (tv !== undefined) merged[key] = tv;
    } else {
      conflicts.push(key);
    }
  }
  return conflicts.length > 0 ? { ok: false, fields: conflicts } : { ok: true, data: merged };
}
