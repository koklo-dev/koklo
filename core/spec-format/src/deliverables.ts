/**
 * The item kinds of the Data, Technical and Architecture deliverables (sprint 13, KO-1301), at their historical paths
 * with English keys. A legacy French table (`TableV2Schema`) or operation (`OperationSchema`) at the same path is read
 * into the new kind and rewritten in English at the next commit; any other legacy file there does not parse and is left
 * alone. The modules (`data`, `technical`, `architecture`) bring their sections and screens; the files are here so the
 * sync can read and write them without importing a module.
 */
import { z } from "zod";
import {
  defineItemFormat,
  groupsFormat,
  ITEM_ENVELOPE,
  ITEM_GROUP,
  ITEM_ID,
  type ItemFormat,
  label,
  oneLine,
  prose,
  slugOfLabel,
  summaryFormat,
} from "./deliverable.ts";
import { TableV2Schema } from "./entities/data-v2.ts";
import { OPERATION_NAME, PATTERNS } from "./entities/ids.ts";
import { OperationSchema, VARIABLE_NAME } from "./entities/technical.ts";

const itemId = z.string().regex(ITEM_ID);
const featureRef = z.string().regex(PATTERNS.feature);
const ruleRef = z.string().regex(PATTERNS.rule);
const FIELD_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

// --- Data ---------------------------------------------------------------------------------------------------------

/** The closed list of a field's types (KO-1304). A reference is a `uuid` naming its table in `reference`. */
export const DATA_FIELD_TYPES = [
  "uuid",
  "text",
  "integer",
  "decimal",
  "boolean",
  "timestamp",
  "date",
  "time",
  "enum",
  "json",
] as const;
export type DataFieldType = (typeof DATA_FIELD_TYPES)[number];

/** A relation's cardinality, from the table to its target. */
export const DATA_CARDINALITIES = ["1-1", "1-0..1", "1-n", "n-1", "n-n"] as const;

export const DataFieldSchema = z
  .strictObject({
    name: z.string().regex(FIELD_NAME),
    type: z.enum(DATA_FIELD_TYPES),
    /** The table's identifier. */
    primary: z.literal(true).optional(),
    required: z.boolean().default(false),
    note: oneLine(300).optional(),
    /** The table this field points to (`clientes`). */
    reference: itemId.optional(),
    /** Holds data about a person (GDPR). */
    personal: z.boolean().default(false),
    /** The values of an `enum`. */
    values: z.array(label(80)).min(1).max(100).optional(),
    /** The longest a `text` may be. */
    max: z.number().int().min(1).max(1_000_000).optional(),
  })
  .refine((field) => field.type !== "enum" || field.values !== undefined, {
    path: ["values"],
    message: "an enum field lists its values",
  });
export type DataField = z.output<typeof DataFieldSchema>;

export const DataTableSchema = z
  .strictObject({
    id: itemId,
    ...ITEM_GROUP,
    title: label(120),
    /** What the table holds, in one sentence (`Rôle`). */
    role: oneLine(500).default(""),
    fields: z.array(DataFieldSchema).max(200),
    relations: z
      .array(z.strictObject({ target: itemId, cardinality: z.enum(DATA_CARDINALITIES) }))
      .max(100)
      .default([]),
    /** The features and rules it comes from. */
    sources: z
      .array(z.union([featureRef, ruleRef]))
      .max(100)
      .optional(),
    ...ITEM_ENVELOPE,
  })
  .refine(
    (table) => new Set(table.fields.map((field) => field.name)).size === table.fields.length,
    { path: ["fields"], message: "two fields have the same name" },
  );
export type DataTable = z.output<typeof DataTableSchema>;

const LEGACY_TYPES: Readonly<Record<string, DataFieldType>> = {
  uuid: "uuid",
  entier: "integer",
  decimal: "decimal",
  booleen: "boolean",
  horodatage: "timestamp",
  date: "date",
  enum: "enum",
  json: "json",
};
const LEGACY_CARDINALITIES: Readonly<Record<string, string>> = {
  "1 → 1": "1-1",
  "1 → 0..1": "1-0..1",
  "1 → n": "1-n",
  "n → 1": "n-1",
  "n ↔ n": "n-n",
};
const tableSlug = (id: string) => id.replace(/^T-/, "");

/**
 * A legacy table (`TableV2Schema`, French keys) as a `data.table`: `nom` is the title, `description` the role, the
 * zone the group, `texte(n)` a text of at most n, `ref(T-x)` a uuid pointing to `x`, "Obligatoire" in the constraints
 * makes the field required (the rest is its note). `resume_client` and a field's `regle` are not carried over.
 */
export function legacyDataTable(raw: unknown): unknown {
  const parsed = TableV2Schema.safeParse(raw);
  if (!parsed.success) return undefined;
  const table = parsed.data;
  return {
    id: tableSlug(table.id),
    ...(table.zone === undefined || slugOfLabel(table.zone) === ""
      ? {}
      : { group: slugOfLabel(table.zone) }),
    title: table.nom,
    role: (table.description ?? "").replace(/\s+/g, " ").trim(),
    fields: table.champs.map((field) => {
      const text = /^texte\((\d+)\)$/.exec(field.type);
      const reference = /^ref\((T-[^)]+)\)$/.exec(field.type);
      const constraints = (field.contraintes ?? "")
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part !== "");
      const required =
        field.cle === "primaire" || constraints.some((part) => /^obligatoire$/i.test(part));
      const note = constraints.filter((part) => !/^obligatoire$/i.test(part)).join(", ");
      return {
        name: field.nom,
        type: text ? "text" : reference ? "uuid" : (LEGACY_TYPES[field.type] ?? field.type),
        ...(field.cle === "primaire" ? { primary: true } : {}),
        required,
        ...(note === "" ? {} : { note }),
        ...(reference?.[1] === undefined ? {} : { reference: tableSlug(reference[1]) }),
        personal: field.donnees_personnelles === true,
        ...(field.valeurs === undefined ? {} : { values: field.valeurs }),
        ...(text?.[1] === undefined ? {} : { max: Number(text[1]) }),
      };
    }),
    relations: (table.relations ?? []).map((relation) => ({
      target: tableSlug(relation.vers),
      cardinality: LEGACY_CARDINALITIES[relation.cardinalite] ?? relation.cardinalite,
    })),
    ...(table.source === undefined ? {} : { sources: table.source }),
  };
}

/** A set of sample data (`data/samples/<id>.yaml`): what it holds and what it is for. */
export const DataSampleSchema = z.strictObject({
  id: itemId,
  ...ITEM_GROUP,
  title: label(120),
  /** What it holds (`Contenu`). */
  content: oneLine(500).default(""),
  /** What it is used for (`Sert à`). */
  purpose: oneLine(500).default(""),
  tables: z.array(itemId).max(100).default([]),
  ...ITEM_ENVELOPE,
});
export type DataSample = z.output<typeof DataSampleSchema>;

// --- Technical ----------------------------------------------------------------------------------------------------

/** A choice of the stack (`tech/stack/<id>.yaml`), grouped by role; an open one shows "to settle". */
export const TechnicalChoiceSchema = z
  .strictObject({
    id: itemId,
    ...ITEM_GROUP,
    /** The role it fills (`Base de données`). */
    role: label(120),
    status: z.enum(["chosen", "open"]),
    choice: label(120).optional(),
    options: z.array(label(120)).max(20).default([]),
    why: oneLine(1000).default(""),
    ...ITEM_ENVELOPE,
  })
  .refine((choice) => choice.status !== "chosen" || choice.choice !== undefined, {
    path: ["choice"],
    message: "a chosen role names its choice",
  });
export type TechnicalChoice = z.output<typeof TechnicalChoiceSchema>;

/** An input or output field of an operation, linked to a Data field (`creneaux.debut`) when it is one. */
export const OperationFieldSchema = z.strictObject({
  name: z.string().regex(/^[A-Za-z][A-Za-z0-9_.[\]]{0,80}$/),
  /** The Data field it carries, `<table>.<field>`. */
  field: z
    .string()
    .regex(/^[a-z0-9][a-z0-9_-]{0,62}\.[a-z_][a-z0-9_]{0,62}$/)
    .optional(),
  /** Its type when it is no Data field. */
  type: label(80).optional(),
  required: z.boolean().optional(),
  note: oneLine(300).optional(),
});

/** An operation of the API (`api/endpoints/<zone>.<verb>.yaml`), grouped by zone; its contract is generated from it. */
export const TechnicalOperationSchema = z.strictObject({
  id: z.string().regex(new RegExp(`^${OPERATION_NAME}$`)),
  ...ITEM_GROUP,
  title: label(200),
  /** The call, `GET /creneaux`. */
  call: label(200).optional(),
  /** Who may call it: `public`, `internal`, or a role or permission. */
  who: label(120),
  access: z.enum(["read", "write", "internal"]),
  component: label(80).optional(),
  input: z.array(OperationFieldSchema).max(100).default([]),
  output: z.array(OperationFieldSchema).max(100).default([]),
  errors: z
    .array(z.strictObject({ code: label(80), when: label(300) }))
    .max(50)
    .default([]),
  features: z.array(featureRef).max(100).default([]),
  rules: z.array(ruleRef).max(100).default([]),
  limit: label(200).optional(),
  ...ITEM_ENVELOPE,
});
export type TechnicalOperation = z.output<typeof TechnicalOperationSchema>;

const LEGACY_ACCESS: Readonly<Record<string, string>> = {
  lecture: "read",
  ecriture: "write",
  interne: "internal",
};

/**
 * A legacy operation (`OperationSchema`, French keys) as a `technical.operation`: `resume` is the title, the zone the
 * group, `permission` who calls it, `entree` and `sortie` the fields, `sert` the features.
 */
export function legacyTechnicalOperation(raw: unknown): unknown {
  const parsed = OperationSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const operation = parsed.data;
  const group = slugOfLabel(operation.zone);
  return {
    id: operation.id,
    ...(group === "" ? {} : { group }),
    title: operation.resume,
    who: operation.permission === "interne" ? "internal" : operation.permission,
    access: LEGACY_ACCESS[operation.type],
    component: operation.composant,
    input: Object.entries(operation.entree).map(([name, entry]) => ({
      name,
      type: entry.type,
      ...(entry.contrainte === undefined ? {} : { note: entry.contrainte }),
    })),
    output: Object.entries(operation.sortie).map(([name, entry]) => ({
      name,
      type: entry.type,
      ...(entry.note === undefined ? {} : { note: entry.note }),
    })),
    errors: operation.erreurs.map((error) => ({ code: error.code, when: error.quand })),
    features: operation.sert,
    rules: operation.regles,
    ...(operation.limite === undefined ? {} : { limit: operation.limite }),
  };
}

/** A measurable requirement (`nfr/NFR-nnn.yaml`), grouped by category. */
export const TechnicalRequirementSchema = z.strictObject({
  id: z.string().regex(/^NFR-\d{3,}$/),
  ...ITEM_GROUP,
  title: label(200),
  /** The measurable target (`< 2 s sur mobile 4G`). */
  target: label(200),
  statement: oneLine(1000).default(""),
  /** How it is checked. */
  verification: oneLine(500).optional(),
  ...ITEM_ENVELOPE,
});
export type TechnicalRequirement = z.output<typeof TechnicalRequirementSchema>;

/** An environment (`tech/environments/<id>.yaml`): its secrets are named, never given. */
export const TechnicalEnvironmentSchema = z.strictObject({
  id: itemId,
  ...ITEM_GROUP,
  title: label(120),
  address: oneLine(300).default(""),
  deployment: oneLine(300).default(""),
  /** The data it runs on (`Jeux d'exemple`). */
  dataSet: oneLine(300).default(""),
  /** The names of its secrets (`STRIPE_SECRET_KEY`), never their values. */
  secrets: z.array(z.string().regex(VARIABLE_NAME).max(80)).max(50).default([]),
  notes: oneLine(1000).optional(),
  ...ITEM_ENVELOPE,
});
export type TechnicalEnvironment = z.output<typeof TechnicalEnvironmentSchema>;

// --- Architecture -------------------------------------------------------------------------------------------------

/**
 * What a component is, as the schema draws it (board DaArchi): a person who uses the site, an application, a service,
 * a database, a queue, or something outside (a provider, an external storage), drawn dashed.
 */
export const ARCHITECTURE_COMPONENT_KINDS = [
  "person",
  "app",
  "service",
  "store",
  "queue",
  "ext",
] as const;

/** A component (`architecture/components/<id>.yaml`), grouped by layer, with its links to the others. */
export const ArchitectureComponentSchema = z.strictObject({
  id: itemId,
  ...ITEM_GROUP,
  title: label(120),
  /** What it is; read from its layer when left out (a person in Utilisateurs, a service elsewhere). */
  kind: z.enum(ARCHITECTURE_COMPONENT_KINDS).optional(),
  role: oneLine(500).default(""),
  technology: label(120).optional(),
  /** The tables of the Data it owns (`rendez_vous`). */
  owns: z.array(itemId).max(200).optional(),
  /** The features it serves (`F-004`). */
  serves: z.array(featureRef).max(200).optional(),
  links: z
    .array(
      z.strictObject({
        to: itemId,
        label: oneLine(120).optional(),
        /** Asynchronous (drawn dotted). */
        async: z.boolean().optional(),
      }),
    )
    .max(50)
    .default([]),
  ...ITEM_ENVELOPE,
});
export type ArchitectureComponent = z.output<typeof ArchitectureComponentSchema>;

/** A decision (`architecture/adr/ADR-nnn.md`): front matter, then its context, decision and consequences. */
export const ArchitectureAdrSchema = z.strictObject({
  id: z.string().regex(/^ADR-\d{3,}$/),
  ...ITEM_GROUP,
  title: label(200),
  status: z.enum(["proposed", "accepted", "superseded"]),
  context: prose(20_000).default(""),
  decision: prose(20_000).default(""),
  consequences: prose(20_000).default(""),
  /** The options set aside, each with why (board DaArchiDecision). */
  alternatives: z
    .array(z.strictObject({ option: label(200), reason: oneLine(500).default("") }))
    .max(20)
    .optional(),
  /** The decision in plain words for the client (`En clair`). */
  plain: oneLine(1000).optional(),
  /** The components it concerns. */
  components: z.array(itemId).max(50).optional(),
  ...ITEM_ENVELOPE,
});
export type ArchitectureAdr = z.output<typeof ArchitectureAdrSchema>;

/** A flow (`architecture/flows/<id>.yaml`): its steps from one component to another. */
export const ArchitectureFlowSchema = z.strictObject({
  id: itemId,
  ...ITEM_GROUP,
  title: label(120),
  description: oneLine(500).default(""),
  steps: z
    .array(
      z.strictObject({
        from: itemId,
        to: itemId,
        label: label(200),
        async: z.boolean().optional(),
        /** An answer going back (drawn dashed in the sequence). */
        reply: z.boolean().optional(),
        /** The case it belongs to (`Paiement réussi`): the steps of a case are framed together. */
        branch: oneLine(120).optional(),
      }),
    )
    .max(100)
    .default([]),
  ...ITEM_ENVELOPE,
});
export type ArchitectureFlow = z.output<typeof ArchitectureFlowSchema>;

// --- The formats --------------------------------------------------------------------------------------------------

/** Where each deliverable's files are. */
export const DELIVERABLE_ROOTS = { data: "data", technical: "tech", architecture: "architecture" };

export const dataGroupsFormat = groupsFormat("data", DELIVERABLE_ROOTS.data);
export const dataTableFormat = defineItemFormat({
  kind: "data.table",
  path: "data/tables/{key}.yaml",
  schema: DataTableSchema,
  plannable: true,
  legacy: legacyDataTable,
});
export const dataSampleFormat = defineItemFormat({
  kind: "data.sample",
  path: "data/samples/{key}.yaml",
  schema: DataSampleSchema,
  plannable: true,
});
export const dataSummaryFormat = summaryFormat("data", DELIVERABLE_ROOTS.data);

export const technicalGroupsFormat = groupsFormat("technical", DELIVERABLE_ROOTS.technical);
export const technicalChoiceFormat = defineItemFormat({
  kind: "technical.choice",
  path: "tech/stack/{key}.yaml",
  schema: TechnicalChoiceSchema,
  plannable: true,
});
export const technicalOperationFormat = defineItemFormat({
  kind: "technical.operation",
  path: "api/endpoints/{key}.yaml",
  key: new RegExp(`^${OPERATION_NAME}$`),
  schema: TechnicalOperationSchema,
  plannable: true,
  legacy: legacyTechnicalOperation,
});
export const technicalRequirementFormat = defineItemFormat({
  kind: "technical.requirement",
  path: "nfr/{key}.yaml",
  key: /^NFR-\d{3,}$/,
  schema: TechnicalRequirementSchema,
  plannable: true,
});
export const technicalEnvironmentFormat = defineItemFormat({
  kind: "technical.environment",
  path: "tech/environments/{key}.yaml",
  schema: TechnicalEnvironmentSchema,
  plannable: true,
});
export const technicalSummaryFormat = summaryFormat("technical", DELIVERABLE_ROOTS.technical);

export const architectureGroupsFormat = groupsFormat(
  "architecture",
  DELIVERABLE_ROOTS.architecture,
);
export const architectureComponentFormat = defineItemFormat({
  kind: "architecture.component",
  path: "architecture/components/{key}.yaml",
  schema: ArchitectureComponentSchema,
  plannable: true,
});
export const architectureAdrFormat = defineItemFormat({
  kind: "architecture.adr",
  path: "architecture/adr/{key}.md",
  key: /^ADR-\d{3,}$/,
  schema: ArchitectureAdrSchema,
  plannable: true,
  markdown: {
    title: (data) => `${String(data.id)} · ${String(data.title)}`,
    sections: { context: "Context", decision: "Decision", consequences: "Consequences" },
  },
});
export const architectureFlowFormat = defineItemFormat({
  kind: "architecture.flow",
  path: "architecture/flows/{key}.yaml",
  schema: ArchitectureFlowSchema,
  plannable: true,
});
export const architectureSummaryFormat = summaryFormat(
  "architecture",
  DELIVERABLE_ROOTS.architecture,
);

/** Every item format of the engine's deliverables, by module (the module flag of their codecs). */
export const DELIVERABLE_ITEM_FORMATS: Readonly<Record<string, readonly ItemFormat<unknown>[]>> = {
  data: [dataGroupsFormat, dataTableFormat, dataSampleFormat, dataSummaryFormat],
  technical: [
    technicalGroupsFormat,
    technicalChoiceFormat,
    technicalOperationFormat,
    technicalRequirementFormat,
    technicalEnvironmentFormat,
    technicalSummaryFormat,
  ],
  architecture: [
    architectureGroupsFormat,
    architectureComponentFormat,
    architectureAdrFormat,
    architectureFlowFormat,
    architectureSummaryFormat,
  ],
} as Readonly<Record<string, readonly ItemFormat<unknown>[]>>;
