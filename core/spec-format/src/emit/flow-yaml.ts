import { stringify } from "yaml";
import { type LegacyFlow, LegacyFlowSchema } from "../entities/index.ts";
import { toPointer } from "../parse/zod-issues.ts";

/** Typed error: `path` is the JSON pointer of the refused value. */
export class EmitFlowError extends Error {
  readonly path: string;

  constructor(message: string, path: string) {
    super(`${message} (${path === "" ? "racine" : path})`);
    this.name = "EmitFlowError";
    this.path = path;
  }
}

const step = (value: { libelle: string; ecran?: string | undefined }) => ({
  libelle: value.libelle,
  ...(value.ecran === undefined ? {} : { ecran: value.ecran }),
});

/**
 * Journey -> canonical YAML (`design/flows/P-<slug>.yaml`): keys in a FIXED order, new objects (no anchor).
 * Pure; only throws `EmitFlowError`. `parseFlowFile(emit(f))` returns `f`, and emission is idempotent.
 */
export function emitFlowYaml(flow: LegacyFlow): string {
  const checked = LegacyFlowSchema.safeParse(flow);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    throw new EmitFlowError(issue?.message ?? "parcours invalide", toPointer(issue?.path ?? []));
  }
  const value = checked.data;
  return stringify(
    {
      id: value.id,
      titre: value.titre,
      acteur: value.acteur,
      depart: step(value.depart),
      etapes: value.etapes.map(step),
      erreurs: value.erreurs.map((error) => ({ etape: error.etape, texte: error.texte })),
      fonctionnalites: [...value.fonctionnalites],
    },
    { lineWidth: 0 },
  );
}
