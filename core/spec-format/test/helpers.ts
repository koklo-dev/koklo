import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { Issue, SpecFile } from "../src/index.ts";

const validDir = resolve(import.meta.dirname, "fixtures/valid");
const v2Dir = resolve(import.meta.dirname, "fixtures/v2");

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

function readTree(dir: string): SpecFile[] {
  return walk(dir)
    .map((file) => ({
      path: relative(dir, file).split("\\").join("/"),
      content: readFileSync(file, "utf8"),
    }))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** The full valid spec (Civinat mini-spec of appendix A), read from disk, sorted by path. */
export const validFiles = (): SpecFile[] => readTree(validDir);

/** Equivalent of the valid spec in v2 format (tables `<slug>.yaml`, endpoints `zone.verbe`, without `relations.yaml`). */
export const v2Files = (): SpecFile[] => readTree(v2Dir);

export function validFile(path: string): string {
  const found = validFiles().find((f) => f.path === path);
  if (!found) throw new Error(`fixture introuvable : ${path}`);
  return found.content;
}

/**
 * Variant of the valid spec: `changes[path] = content` adds or replaces a file,
 * `null` deletes it. A single defect per invalid fixture.
 */
export function withFiles(changes: Record<string, string | null>): SpecFile[] {
  const byPath = new Map(validFiles().map((f) => [f.path, f.content]));
  for (const [path, content] of Object.entries(changes)) {
    if (content === null) byPath.delete(path);
    else byPath.set(path, content);
  }
  return [...byPath].map(([path, content]) => ({ path, content }));
}

/** Replaces `from` with `to` in a valid fixture (fails if `from` is absent: no silent patch). */
export function patch(path: string, from: string, to: string): string {
  const content = validFile(path);
  if (!content.includes(from)) throw new Error(`motif absent de ${path} : ${from}`);
  return content.replace(from, to);
}

export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

export const codes = (issues: readonly Issue[]): string[] => issues.map((i) => i.code);

/** Deterministic pseudo-random generator (LCG), fixed seed: no `Math.random` in the tests. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}
