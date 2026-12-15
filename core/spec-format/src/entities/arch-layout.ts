import { parse, stringify } from "yaml";
import { z } from "zod";
import { toPointer } from "../parse/zod-issues.ts";
import { componentId, roleId } from "./ids.ts";
import { LAYOUT_COORD_MAX, LAYOUT_MAX_ENTRIES } from "./layout.ts";

/** Layout of the architecture diagram (TK-112, B542): outside the model, `kindOf` ignores it, never indexed. */
export const ARCH_LAYOUT_PATH = "architecture/_layout.yaml";

const coordinate = z.number().int().min(0).max(LAYOUT_COORD_MAX);
const nodeId = z.union([componentId, roleId]);

/** `architecture/_layout.yaml`: `positions` per component (C-<slug>) or actor (RL-<slug>), never another key. */
export const ArchLayoutSchema = z.strictObject({
  positions: z
    .record(nodeId, z.strictObject({ x: coordinate, y: coordinate }))
    .refine((positions) => Object.keys(positions).length <= LAYOUT_MAX_ENTRIES, {
      message: `au plus ${LAYOUT_MAX_ENTRIES} nœuds positionnés`,
    }),
});

export type ArchLayoutPositions = z.output<typeof ArchLayoutSchema>["positions"];

/** Typed error: `path` is the JSON pointer of the refused value. */
export class EmitArchLayoutError extends Error {
  readonly path: string;

  constructor(message: string, path: string) {
    super(`${message} (${path === "" ? "racine" : path})`);
    this.name = "EmitArchLayoutError";
    this.path = path;
  }
}

/** Positions -> canonical `architecture/_layout.yaml`: sorted by identifier, `x` then `y`. Only throws `EmitArchLayoutError`. */
export function emitArchLayoutYaml(positions: ArchLayoutPositions): string {
  const checked = ArchLayoutSchema.safeParse({ positions });
  if (!checked.success) {
    const issue = checked.error.issues[0];
    throw new EmitArchLayoutError(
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

/** Reads `architecture/_layout.yaml` back; an unreadable or off-schema text is refused without an exception. */
export function parseArchLayout(
  text: string,
): { ok: true; positions: ArchLayoutPositions } | { ok: false; message: string } {
  let raw: unknown;
  try {
    raw = parse(text);
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "YAML illisible" };
  }
  const checked = ArchLayoutSchema.safeParse(raw);
  return checked.success
    ? { ok: true, positions: checked.data.positions }
    : { ok: false, message: checked.error.issues[0]?.message ?? "mise en page invalide" };
}
