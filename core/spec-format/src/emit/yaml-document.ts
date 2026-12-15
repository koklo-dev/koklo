import { stringify } from "yaml";
import type { z } from "zod";
import { toPointer } from "../parse/zod-issues.ts";
import type { EmitError } from "./errors.ts";

/** List omitted when it is empty: a minimal file stays readable (`undefined` is not written). */
export const listIf = <T>(items: readonly T[]): T[] | undefined =>
  items.length === 0 ? undefined : [...items];

/** Field table omitted when it is empty, values put back in canonical form. */
export const recordIf = <T, U>(
  record: Readonly<Record<string, T>>,
  shape: (value: T) => U,
): Record<string, U> | undefined => {
  const entries = Object.entries(record);
  return entries.length === 0
    ? undefined
    : Object.fromEntries(entries.map(([key, value]) => [key, shape(value)]));
};

/**
 * Value validated again then written as canonical YAML: `shape` sets the key order, an `undefined` value is omitted.
 * Only throws the given emission error, with the pointer of the first refused value.
 */
export function emitYaml<S extends z.ZodType>(
  schema: S,
  value: unknown,
  failure: { new (message: string, path: string): EmitError; readonly fallback: string },
  shape: (checked: z.output<S>) => object,
): string {
  const checked = schema.safeParse(value);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    throw new failure(issue?.message ?? failure.fallback, toPointer(issue?.path ?? []));
  }
  return stringify(shape(checked.data), { lineWidth: 0 });
}
