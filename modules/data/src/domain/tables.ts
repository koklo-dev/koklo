import { z } from "@koklo/kit";

/**
 * A data table and its fields, as a person writes them (KO-1304). The file itself is `core/spec-format`'s `data.table`
 * (`data/tables/<id>.yaml`), which the codec checks whole; a module imports only the Kit, so the closed lists are
 * written again here, and the API's tests check they stay the format's.
 */

/** The closed list of a field's types. A reference is a `uuid` naming its table in `reference`. */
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

/** A relation's cardinality, from the table to its target (`n-1`: many rendez-vous, one cliente). */
export const DATA_CARDINALITIES = ["1-1", "1-0..1", "1-n", "n-1", "n-n"] as const;
export type DataCardinality = (typeof DATA_CARDINALITIES)[number];

/** A table's or a sample set's id: lower case, digits, `_` or `-` (`rendez_vous`). */
export const TABLE_ID = /^[a-z0-9][a-z0-9_-]{0,62}$/;
const FIELD_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

const oneLine = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim());

/** Keys whose value is undefined are left out, so the file holds only what was written. */
const compact = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

export const FieldInput = z
  .object({
    name: z.string().trim().regex(FIELD_NAME),
    type: z.enum(DATA_FIELD_TYPES),
    primary: z.literal(true).optional(),
    required: z.boolean().default(false),
    note: oneLine(300)
      .optional()
      .transform((value) => (value ? value : undefined)),
    reference: z
      .string()
      .trim()
      .regex(TABLE_ID)
      .optional()
      .or(z.literal("").transform(() => undefined)),
    personal: z.boolean().default(false),
    values: z
      .array(oneLine(80).pipe(z.string().min(1)))
      .min(1)
      .max(100)
      .optional(),
    max: z.number().int().min(1).max(1_000_000).optional(),
  })
  .refine((field) => field.reference === undefined || field.type === "uuid", {
    path: ["type"],
    message: "a reference is a uuid",
  })
  .refine((field) => field.type !== "enum" || field.values !== undefined, {
    path: ["values"],
    message: "an enum field lists its values",
  })
  .transform(compact);
/** A field as the spec holds it. */
export interface DataFieldInput {
  readonly name: string;
  readonly type: DataFieldType;
  readonly primary?: true;
  readonly required?: boolean;
  readonly note?: string;
  readonly reference?: string;
  readonly personal?: boolean;
  readonly values?: readonly string[];
  readonly max?: number;
}

export const RelationInput = z.object({
  target: z.string().trim().regex(TABLE_ID),
  cardinality: z.enum(DATA_CARDINALITIES),
});

export const TableInput = z
  .object({
    title: oneLine(120).pipe(z.string().min(1)),
    role: oneLine(500).default(""),
    fields: z.array(FieldInput).max(200).default([]),
    relations: z.array(RelationInput).max(100).default([]),
    sources: z
      .array(z.string().regex(/^(?:F|R)-\d{3}$/))
      .max(100)
      .optional(),
  })
  .refine(
    (table) => new Set(table.fields.map((field) => field.name)).size === table.fields.length,
    {
      path: ["fields"],
      message: "two fields have the same name",
    },
  )
  .transform(compact);
export type DataTableInput = z.output<typeof TableInput>;

export const SampleInput = z
  .object({
    title: oneLine(120).pipe(z.string().min(1)),
    content: oneLine(500).default(""),
    purpose: oneLine(500).default(""),
    tables: z.array(z.string().trim().regex(TABLE_ID)).max(100).default([]),
  })
  .transform(compact);

/** A table as the spec holds it (what the operations read back). */
export interface StoredTable {
  readonly id?: string;
  readonly group?: string;
  readonly title?: string;
  readonly role?: string;
  readonly fields?: readonly DataFieldInput[];
  readonly relations?: readonly { readonly target: string; readonly cardinality: string }[];
  readonly sources?: readonly string[];
}

const fieldsOf = (table: StoredTable) => (Array.isArray(table.fields) ? table.fields : []);
const relationsOf = (table: StoredTable) => (Array.isArray(table.relations) ? table.relations : []);

/** What a table names that does not exist: a field's reference, a relation's target. */
export type ReferenceIssue =
  | { readonly kind: "field"; readonly field: string; readonly table: string }
  | { readonly kind: "relation"; readonly table: string };

/**
 * The tables a table names that are not among `tables` (from the old rule 4 of `core/spec-format`, `rule4-data.ts`):
 * each field whose reference names a missing table, then each relation whose target is missing. A table may name
 * itself (`self`). Pure.
 */
export function referenceIssues(
  table: StoredTable,
  tables: readonly string[],
  self: string,
): ReferenceIssue[] {
  const known = new Set([...tables, self]);
  return [
    ...fieldsOf(table)
      .filter((field) => field.reference !== undefined && !known.has(field.reference))
      .map((field) => ({
        kind: "field" as const,
        field: field.name,
        table: field.reference as string,
      })),
    ...relationsOf(table)
      .filter((relation) => !known.has(relation.target))
      .map((relation) => ({ kind: "relation" as const, table: relation.target })),
  ];
}

/** The tables a sample set names that do not exist. Pure. */
export function missingSampleTables(
  sample: { readonly tables?: readonly string[] },
  tables: readonly string[],
): string[] {
  const known = new Set(tables);
  return (sample.tables ?? []).filter((table) => !known.has(table));
}

/** The tables a table is linked to, in order and once each: its relations' targets, then its fields' references. */
export function linkedTables(table: StoredTable): string[] {
  return [
    ...new Set([
      ...relationsOf(table).map((relation) => relation.target),
      ...fieldsOf(table).flatMap((field) => (field.reference ? [field.reference] : [])),
    ]),
  ];
}

/**
 * One link of the diagram: from a table to another, the field that holds it (null for a relation no field holds, such
 * as a many to many), its cardinality, and whether the reference may be empty.
 */
export interface DataLink {
  readonly from: string;
  readonly field: string | null;
  readonly to: string;
  readonly cardinality: DataCardinality;
  readonly optional: boolean;
}

const isCardinality = (value: string): value is DataCardinality =>
  (DATA_CARDINALITIES as readonly string[]).includes(value);

/**
 * The links between the tables, in the tables' order: each table's relations, then each reference no relation
 * declares (a reference is many to one, `n-1`). A link is optional when the field that holds it is not required
 * (`rendez_vous → employees`, `n → 1, facultatif`). Links to a table that does not exist are left out. Pure.
 */
export function linksOf(tables: readonly (StoredTable & { readonly id: string })[]): DataLink[] {
  const known = new Set(tables.map((table) => table.id));
  return tables.flatMap((table) => {
    const fields = fieldsOf(table);
    const optionalTo = (target: string) => {
      const holding = fields.filter((field) => field.reference === target);
      return holding.length > 0 && holding.every((field) => !field.required);
    };
    const fieldTo = (target: string) =>
      fields.find((field) => field.reference === target)?.name ?? null;
    const declared = relationsOf(table)
      .filter((relation) => known.has(relation.target) && isCardinality(relation.cardinality))
      .map((relation) => ({
        from: table.id,
        field: fieldTo(relation.target),
        to: relation.target,
        cardinality: relation.cardinality as DataCardinality,
        optional: optionalTo(relation.target),
      }));
    const implied = [
      ...new Set(fields.flatMap((field) => (field.reference ? [field.reference] : []))),
    ]
      .filter((target) => known.has(target) && !declared.some((link) => link.to === target))
      .map((target) => ({
        from: table.id,
        field: fieldTo(target),
        to: target,
        cardinality: "n-1" as const,
        optional: optionalTo(target),
      }));
    return [...declared, ...implied];
  });
}

/** How a field's type reads in a sheet: `→ clientes` for a reference, else the type's message key. */
export const typeCell = (field: DataFieldInput): string =>
  field.reference ? `→ ${field.reference}` : `data.type.${field.type}`;

/** How a field's note reads: its note, `Clé` for the table's identifier without one. */
export const noteCell = (field: DataFieldInput): string =>
  field.note ?? (field.primary ? "data.field.primary" : "");

export const tableFields = fieldsOf;

/**
 * The two ends of a link as the diagram writes them, the table's then its target's (`n` and `1`): an optional link's
 * target end reads `0..1` (`rendez_vous → employees`). Pure.
 */
export function cardinalityEnds(
  link: Pick<DataLink, "cardinality" | "optional">,
): [string, string] {
  const [from = "n", to = "1"] = link.cardinality.split(/-(?=[0-9n])/);
  return [from, link.optional && to === "1" ? "0..1" : to];
}
