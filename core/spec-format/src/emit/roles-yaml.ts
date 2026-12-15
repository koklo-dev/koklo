import { stringify } from "yaml";
import { type RolesFile, RolesFileSchema } from "../entities/index.ts";
import { toPointer } from "../parse/zod-issues.ts";

/** Typed error: `path` is the JSON pointer of the refused value. */
export class EmitRolesError extends Error {
  readonly path: string;

  constructor(message: string, path: string) {
    super(`${message} (${path === "" ? "racine" : path})`);
    this.name = "EmitRolesError";
    this.path = path;
  }
}

/**
 * Canonical `domain/roles.yaml`: roles then permissions, keys in a FIXED order, new objects (no anchor). The
 * restrictions keep their insertion order. Pure; `parseSpecFiles(emit(f))` returns `f`, emission is idempotent.
 */
export function emitRolesYaml(file: RolesFile): string {
  const checked = RolesFileSchema.safeParse(file);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    throw new EmitRolesError(issue?.message ?? "rôles invalides", toPointer(issue?.path ?? []));
  }
  const { roles, permissions } = checked.data;
  return stringify(
    {
      roles: roles.map((role) => ({
        id: role.id,
        nom: role.nom,
        ...(role.description === undefined ? {} : { description: role.description }),
        permissions: [...role.permissions],
        ...(role.restrictions === undefined ? {} : { restrictions: { ...role.restrictions } }),
      })),
      permissions: permissions.map((permission) => ({
        id: permission.id,
        ...(permission.libelle === undefined ? {} : { libelle: permission.libelle }),
        action: permission.action,
        ressource: permission.ressource,
        ...(permission.conditions.length === 0 ? {} : { conditions: [...permission.conditions] }),
        ...(permission.endpoints.length === 0 ? {} : { endpoints: [...permission.endpoints] }),
      })),
    },
    { lineWidth: 0 },
  );
}
