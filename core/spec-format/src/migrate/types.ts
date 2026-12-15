import type { Issue } from "../types.ts";

/** A file change: write (full content) or deletion. Paths relative to the spec's root. */
export type MigrationChange =
  | { readonly path: string; readonly content: string }
  | { readonly path: string; readonly delete: true };

/** Result of a step or of the migration: never a change if there is an issue (all or nothing). */
export interface MigrationResult {
  readonly changes: MigrationChange[];
  readonly issues: Issue[];
}

export const writeOf = (path: string, content: string): MigrationChange => ({ path, content });
export const deleteOf = (path: string): MigrationChange => ({ path, delete: true });
