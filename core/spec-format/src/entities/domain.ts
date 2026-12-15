import { z } from "zod";
import { endpointId, featureId, permissionId, roleId, ruleId, tableId } from "./ids.ts";

export const PERMISSION_ACTIONS = ["lire", "creer", "modifier", "supprimer", "executer"] as const;

/** Business name of a resource or an action (`agenda`, `modifier`): same alphabet as the token of a `PM-`. */
const businessName = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/);

export const RoleSchema = z.strictObject({
  id: roleId,
  nom: z.string().min(1),
  description: z.string().optional(),
  permissions: z.array(permissionId).default([]),
  /** Restriction of the role for a permission it carries (`PM-… -> « les siennes »`), TK-103 (B338 c). */
  restrictions: z.record(permissionId, z.string().min(1)).optional(),
});

export const PermissionSchema = z.strictObject({
  id: permissionId,
  libelle: z.string().min(1).optional(),
  /** An action of the closed vocabulary or a business name (`PM-agenda.lire`, TK-103). */
  action: z.union([z.enum(PERMISSION_ACTIONS), businessName]),
  /** A `T-` table, an `E-` endpoint or a business name: rule 4 only checks the first two. */
  ressource: z.union([tableId, endpointId, businessName]),
  conditions: z.array(z.string()).default([]),
  endpoints: z.array(endpointId).default([]),
});

/** Shape of `domain/roles.yaml`: both lists are optional (scaffold `roles: []`). */
export const RolesFileSchema = z.strictObject({
  roles: z.array(RoleSchema).default([]),
  permissions: z.array(PermissionSchema).default([]),
});

/** Front matter of a rule `domain/rules/R-nnn-slug.md` plus the statement and examples of the body. */
export const BusinessRuleSchema = z.strictObject({
  id: ruleId,
  /** Short title (TK-103): optional in the schema (existing files), required on creation by the contract. */
  titre: z.string().min(1).optional(),
  type: z.enum(["contrainte", "calcul", "workflow"]),
  tables: z.array(tableId).default([]),
  endpoints: z.array(endpointId).default([]),
  /** Names of the states of a workflow; the first one is the initial state (TK-103, B338 b). */
  etats: z.array(z.string().min(1)).optional(),
  /** Features that apply the rule. */
  fonctionnalites: z.array(featureId).optional(),
  enonce: z.string().min(1),
  exemples: z.array(z.string()).default([]),
});

export type Role = z.output<typeof RoleSchema>;
export type Permission = z.output<typeof PermissionSchema>;
export type PermissionAction = Permission["action"];
export type RolesFile = z.output<typeof RolesFileSchema>;
export type BusinessRule = z.output<typeof BusinessRuleSchema>;
