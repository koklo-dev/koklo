import { defineOperation, type OperationContext, z } from "@koklo/kit";
import { DATA_SECTIONS, GROUP_KIND, TABLE_KIND } from "../deliverable.ts";
import {
  DATA_CARDINALITIES,
  DATA_FIELD_TYPES,
  linksOf,
  type StoredTable,
  tableFields,
} from "../domain/tables.ts";

const VersionAsked = z.string().trim().max(32);

/** A field as the diagram draws it: its name, its type, the key, the table it cites, a personal data. */
const fieldOut = z.object({
  name: z.string(),
  type: z.enum(DATA_FIELD_TYPES),
  primary: z.boolean(),
  required: z.boolean(),
  reference: z.string().nullable(),
  personal: z.boolean(),
  note: z.string(),
});

/** A table with what the diagram and its sheet show (boards DaDonnees, DaDonneesTable). */
const tableOut = z.object({
  id: z.string(),
  title: z.string(),
  role: z.string(),
  fields: z.array(fieldOut),
  /** The features and rules it comes from (`F-004`, `R-002`). */
  sources: z.array(z.string()),
});

export const diagramOutput = z.object({
  /** The domains (the Tables section's groups), in their order, each with its tables. */
  domains: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      description: z.string(),
      tables: z.array(tableOut),
    }),
  ),
  /** Tables in no domain. */
  ungrouped: z.array(tableOut),
  /** The links between the tables, with the field that holds each and their cardinality. */
  links: z.array(
    z.object({
      from: z.string(),
      field: z.string().nullable(),
      to: z.string(),
      cardinality: z.enum(DATA_CARDINALITIES),
      optional: z.boolean(),
    }),
  ),
  tables: z.number().int().min(0),
});
export type DataDiagram = z.output<typeof diagramOutput>;

type Table = StoredTable & { readonly id: string; readonly title: string };

/** The tables of a version (`0.1.0`), or every table, with their groups file: what the diagram and `fieldsFor` read. */
export async function readTables(
  ctx: OperationContext,
  version?: string,
): Promise<{
  tables: Table[];
  domains: { id: string; title: string; description: string }[];
}> {
  const number = version?.replace(/^v/, "");
  const [items, [groups]] = await Promise.all([
    ctx.spec.list(TABLE_KIND),
    ctx.spec.list(GROUP_KIND),
  ]);
  const tables = items
    .filter((item) => number === undefined || item.plannedFor === number)
    .map((item) => {
      const data = item.data as StoredTable;
      return {
        ...data,
        id: item.key,
        title: typeof data.title === "string" ? data.title : item.key,
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
  const listed = groups?.data[DATA_SECTIONS.tables];
  const domains = (Array.isArray(listed) ? listed : []).flatMap((group) => {
    const { id, title, description } = (group ?? {}) as Record<string, unknown>;
    return typeof id === "string" && typeof title === "string"
      ? [{ id, title, description: typeof description === "string" ? description : "" }]
      : [];
  });
  return { tables, domains };
}

/**
 * `data.diagram` (KO-1304, redone on board DaDonnees): the domains with their tables and every field, then the links
 * between the tables, from the field that holds each, with their cardinality, for one version (the one given) or every
 * table.
 */
export const readDiagram = defineOperation({
  id: "data.diagram",
  summary:
    "Gives the Data deliverable's diagram: its domains in order, each with its tables and their fields (type, key, the table a field cites, personal data), the tables in no domain, and the links between the tables with the field that holds each, their cardinality (n-1, 1-1…) and whether they are optional, for one `version` (0.1.0) or every table.",
  permission: "data.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), version: VersionAsked.optional() }),
  output: diagramOutput,
  async run({ input, ctx }) {
    const { tables, domains } = await readTables(ctx, input.version);
    const short = (table: Table) => ({
      id: table.id,
      title: table.title,
      role: typeof table.role === "string" ? table.role : "",
      fields: tableFields(table).map((field) => ({
        name: field.name,
        type: field.type,
        primary: field.primary === true,
        required: field.required === true,
        reference: field.reference ?? null,
        personal: field.personal === true,
        note: field.note ?? "",
      })),
      sources: Array.isArray(table.sources)
        ? table.sources.filter((item): item is string => typeof item === "string")
        : [],
    });
    const known = new Set(domains.map((domain) => domain.id));
    return {
      domains: domains.map((domain) => ({
        ...domain,
        tables: tables.filter((table) => table.group === domain.id).map(short),
      })),
      ungrouped: tables
        .filter((table) => table.group === undefined || !known.has(table.group))
        .map(short),
      links: linksOf(tables),
      tables: tables.length,
    };
  },
});
