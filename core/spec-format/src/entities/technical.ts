import { z } from "zod";
import type { ComponentType } from "./architecture.ts";
import { FEATURE_ZONE_MAX_LENGTH } from "./feature.ts";
import {
  adrId,
  componentId,
  environmentId,
  featureId,
  nfrId,
  operationId,
  PATTERNS,
  permissionId,
  ruleId,
  stackId,
} from "./ids.ts";

/**
 * Formats of the technical specification (TK-115, handover 12 §1, B719 to B723): `tech/stack/<slug>.yaml`,
 * `api/endpoints/<zone.verbe>.yaml`, `nfr/NFR-nnn.yaml` and `tech/environments.yaml`. Closed objects, French keys.
 */
const line = z.string().min(1);

export const STACK_LAYERS = [
  "applications",
  "services",
  "donnees",
  "externes",
  "exploitation",
] as const;
export const STACK_ICONS = [
  "web",
  "hub",
  "key",
  "database",
  "queue",
  "sms",
  "mail",
  "cloud",
  "monitoring",
  "rocket_launch",
  "search",
  "payments",
] as const;
export const STACK_STATUSES = ["choisi", "a_trancher"] as const;
export const OPERATION_TYPES = ["lecture", "ecriture", "interne"] as const;
export const NFR_CATEGORIES = [
  "donnees",
  "performance",
  "securite",
  "disponibilite",
  "accessibilite",
  "exploitation",
] as const;
export const NFR_VERIFICATION_MODES = ["scenario", "mesure_ci", "manuel", "a_definir"] as const;
export const ENVIRONMENT_DATA = ["jeux_exemple", "copie_anonymisee", "reelles"] as const;
export const ENVIRONMENT_DEPLOYMENTS = ["fusion", "validation", "manuel"] as const;
export const INTEGRATION_STATUSES = [
  "a_trancher",
  "compte_a_creer",
  "configure",
  "connecte",
] as const;
/** Name of an environment variable: the spec only carries its name and use, never the value. */
export const VARIABLE_NAME = /^[A-Z][A-Z0-9_]*$/;
/** Input or output field of an operation (`serviceId`, `lignes[].id`). */
export const OPERATION_FIELD_NAME = /^[A-Za-z][A-Za-z0-9_.[\]]*$/;

export type StackLayer = (typeof STACK_LAYERS)[number];

const LAYER_OF_COMPONENT: Readonly<Record<ComponentType, StackLayer>> = {
  app: "applications",
  service: "services",
  store: "donnees",
  queue: "donnees",
  ext: "externes",
};

/** Layer of a choice created without one: that of its first component, "exploitation" without a component (B719). */
export const stackLayerOf = (type: ComponentType | undefined): StackLayer =>
  type === undefined ? "exploitation" : LAYER_OF_COMPONENT[type];

const criterion = z.strictObject({
  nom: line,
  /** Numeric values estimated by the agent (B734). */
  estimation: z.boolean().optional(),
  /** One value per option, in the same order; "—" if unknown. */
  valeurs: z.array(line),
});

/** What must agree in a choice, whatever the field names (file or proposal). */
export interface StackCoherence {
  readonly chosen: boolean;
  readonly choice: string | undefined;
  readonly recommended: string | undefined;
  readonly options: readonly string[];
  readonly criteriaValues: readonly (readonly string[])[];
}

type StackKeys = Readonly<Record<"choice" | "recommended" | "criteria" | "values", string>>;
export type StackProblem = { message: string; path: (string | number)[] };

/**
 * Inconsistencies of a choice: choice depending on the status, distinct options, recommendation among them, one criterion value
 * per option. `keys` names the pointer's fields in the validated shape.
 */
export function stackProblems(stack: StackCoherence, keys: StackKeys): StackProblem[] {
  const problems: StackProblem[] = [];
  const report = (message: string, ...path: (string | number)[]) =>
    problems.push({ message, path });
  if (stack.chosen !== (stack.choice !== undefined)) {
    report("un choix retenu le nomme, un choix à trancher n'en porte aucun", keys.choice);
  }
  if (new Set(stack.options).size !== stack.options.length) {
    report("les options sont distinctes", "options");
  }
  if (stack.recommended !== undefined && !stack.options.includes(stack.recommended)) {
    report("l'option recommandée est l'une des options", keys.recommended);
  }
  stack.criteriaValues.forEach((values, i) => {
    if (values.length === stack.options.length) return;
    report("une valeur par option", keys.criteria, i, keys.values);
  });
  return problems;
}

const FILE_KEYS: StackKeys = {
  choice: "choix",
  recommended: "recommande",
  criteria: "criteres",
  values: "valeurs",
};

/** Technical choice `tech/stack/<slug>.yaml`: one choice per architecture role. */
export const StackSchema = z
  .strictObject({
    id: stackId,
    couche: z.enum(STACK_LAYERS),
    icone: z.enum(STACK_ICONS).optional(),
    role: line,
    statut: z.enum(STACK_STATUSES),
    choix: line.optional(),
    recommande: line.optional(),
    composants: z.array(componentId).default([]),
    options: z.array(line).min(2),
    criteres: z.array(criterion).default([]),
    pourquoi: line,
    en_clair: line.optional(),
    exigences: z.array(nfrId).default([]),
    decisions: z.array(adrId).default([]),
  })
  .superRefine((stack, ctx) => {
    const coherence = {
      chosen: stack.statut === "choisi",
      choice: stack.choix,
      recommended: stack.recommande,
      options: stack.options,
      criteriaValues: stack.criteres.map((entry) => entry.valeurs),
    };
    for (const problem of stackProblems(coherence, FILE_KEYS)) {
      ctx.addIssue({ code: "custom", ...problem });
    }
  });

const fieldName = z.string().regex(OPERATION_FIELD_NAME);

/** Operation `api/endpoints/<zone.verbe>.yaml`: independent of any language; the contract is generated from it. */
export const OperationSchema = z.strictObject({
  id: operationId,
  type: z.enum(OPERATION_TYPES),
  zone: z.string().min(1).max(FEATURE_ZONE_MAX_LENGTH),
  composant: componentId,
  permission: z.union([z.enum(["public", "interne"]), permissionId]),
  resume: line,
  entree: z
    .record(fieldName, z.strictObject({ type: line, contrainte: line.optional() }))
    .default({}),
  sortie: z.record(fieldName, z.strictObject({ type: line, note: line.optional() })).default({}),
  erreurs: z
    .array(z.strictObject({ code: line, quand: line, regle: ruleId.optional() }))
    .default([]),
  regles: z.array(ruleId).default([]),
  sert: z.array(featureId).default([]),
  limite: line.optional(),
});

const nfrLink = z
  .string()
  .regex(
    new RegExp(
      [PATTERNS.component, PATTERNS.stack, PATTERNS.adr, PATTERNS.rule]
        .map((pattern) => pattern.source)
        .join("|"),
    ),
  );

/** Non-functional requirement `nfr/NFR-nnn.yaml`: a measurable target and its verification. */
export const NfrSchema = z.strictObject({
  id: nfrId,
  categorie: z.enum(NFR_CATEGORIES),
  titre: line,
  cible: line,
  enonce: line,
  verification: z.strictObject({ mode: z.enum(NFR_VERIFICATION_MODES), detail: line.optional() }),
  liens: z.array(nfrLink).default([]),
});

export const EnvironmentSchema = z.strictObject({
  id: environmentId,
  nom: line,
  adresse: line,
  hebergement: line,
  base: line,
  donnees: z.enum(ENVIRONMENT_DATA),
  deploiement: z.enum(ENVIRONMENT_DEPLOYMENTS).optional(),
  acces: line.optional(),
  /** Free rows of the table (e.g. "SMS"). */
  lignes: z.array(z.strictObject({ libelle: line, valeur: line })).optional(),
});

const unique = <T>(items: readonly T[], keyOf: (item: T) => string): boolean =>
  new Set(items.map(keyOf)).size === items.length;

/** `tech/environments.yaml`: environments, variables (names only) and external integrations. */
export const EnvironmentsFileSchema = z.strictObject({
  environnements: z
    .array(EnvironmentSchema)
    .default([])
    .refine((list) => unique(list, (entry) => entry.id), "les identifiants sont uniques"),
  variables: z
    .array(z.strictObject({ nom: z.string().regex(VARIABLE_NAME), usage: line }))
    .default([])
    .refine((list) => unique(list, (entry) => entry.nom), "les noms de variable sont uniques"),
  integrations: z
    .array(z.strictObject({ service: line, usage: line, statut: z.enum(INTEGRATION_STATUSES) }))
    .default([]),
});

export type Stack = z.output<typeof StackSchema>;
/** Entity before the default values: what emission accepts. */
export type StackInput = z.input<typeof StackSchema>;
export type Operation = z.output<typeof OperationSchema>;
export type OperationInput = z.input<typeof OperationSchema>;
export type Nfr = z.output<typeof NfrSchema>;
export type NfrInput = z.input<typeof NfrSchema>;
export type Environment = z.output<typeof EnvironmentSchema>;
export type EnvironmentsFile = z.output<typeof EnvironmentsFileSchema>;
export type EnvironmentsFileInput = z.input<typeof EnvironmentsFileSchema>;
