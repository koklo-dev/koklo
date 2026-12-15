import { z } from "zod";

/** Constraint keywords the provider's structured output does not handle: strict Zod applies them. */
const UNSUPPORTED = new Set([
  "$schema",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "pattern",
  "format",
]);

function withoutConstraints(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(withoutConstraints);
  if (typeof node !== "object" || node === null) return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !UNSUPPORTED.has(key))
      .map(([key, value]) => [key, withoutConstraints(value)]),
  );
}

/** JSON schema asked of the provider: the structure only; the bounds are checked again by Zod. */
export function jsonSchemaOf(schema: z.ZodType): Readonly<Record<string, unknown>> {
  return withoutConstraints(z.toJSONSchema(schema, { io: "output" })) as Record<string, unknown>;
}
