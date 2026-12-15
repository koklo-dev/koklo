import { parse, stringify } from "yaml";
import { z } from "zod";
import { toPointer } from "../parse/zod-issues.ts";
import { tableId } from "./ids.ts";

/** Layout file of the data model diagram (TK-108, B418): outside the model, `kindOf` ignores it. */
export const LAYOUT_PATH = "data/_layout.yaml";
/** Bounds: integer coordinates from 0 to 20000, 500 tables at most. */
export const LAYOUT_COORD_MAX = 20000;
export const LAYOUT_MAX_ENTRIES = 500;

const coordinate = z.number().int().min(0).max(LAYOUT_COORD_MAX);

/** `data/_layout.yaml`: `positions` per table identifier (T-<slug>), never another key. */
export const LayoutSchema = z.strictObject({
  positions: z
    .record(tableId, z.strictObject({ x: coordinate, y: coordinate }))
    .refine((positions) => Object.keys(positions).length <= LAYOUT_MAX_ENTRIES, {
      message: `au plus ${LAYOUT_MAX_ENTRIES} tables positionnées`,
    }),
});

export type Layout = z.output<typeof LayoutSchema>;
export type LayoutPositions = Layout["positions"];

/** Typed error: `path` is the JSON pointer of the refused value. */
export class EmitLayoutError extends Error {
  readonly path: string;

  constructor(message: string, path: string) {
    super(`${message} (${path === "" ? "racine" : path})`);
    this.name = "EmitLayoutError";
    this.path = path;
  }
}

/**
 * Positions -> canonical `data/_layout.yaml`: tables sorted by identifier, `x` then `y`, integers. Pure; only throws
 * `EmitLayoutError`.
 */
export function emitLayoutYaml(positions: LayoutPositions): string {
  const checked = LayoutSchema.safeParse({ positions });
  if (!checked.success) {
    const issue = checked.error.issues[0];
    throw new EmitLayoutError(
      issue?.message ?? "mise en page invalide",
      toPointer(issue?.path ?? []),
    );
  }
  const sorted = Object.keys(checked.data.positions)
    .sort()
    .map((id) => {
      const { x, y } = checked.data.positions[id] as { x: number; y: number };
      return [id, { x, y }] as const;
    });
  return stringify({ positions: Object.fromEntries(sorted) }, { lineWidth: 0 });
}

/** Reads `data/_layout.yaml` back; an unreadable or off-schema text is refused without an exception. */
export function parseLayout(
  text: string,
): { ok: true; positions: LayoutPositions } | { ok: false; message: string } {
  let raw: unknown;
  try {
    raw = parse(text);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "YAML illisible" };
  }
  const checked = LayoutSchema.safeParse(raw);
  return checked.success
    ? { ok: true, positions: checked.data.positions }
    : { ok: false, message: checked.error.issues[0]?.message ?? "mise en page invalide" };
}
