import { defineOperation, type OperationContext, z } from "@koklo/kit";
import { DATA_SECTIONS, GROUP_KIND, TABLE_KIND } from "../deliverable.ts";
import { DATA_CARDINALITIES, linksOf, type StoredTable } from "../domain/tables.ts";

const VersionAsked = z.string().trim().max(32);

const tableOut = z.object({ id: z.string(), title: z.string() });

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
  /** The links between the tables, with their cardinality. */
  links: z.array(
    z.object({
      from: z.string(),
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
 * `data.diagram` (KO-1304, board FinDonnees): the domains as boxes with their tables, then the links between the
 * tables and their cardinality, for one version (the one given) or every table.
 */
export const readDiagram = defineOperation({
  id: "data.diagram",
  summary:
    "Gives the Data deliverable's diagram: its domains in order, each with its tables, the tables in no domain, and the links between the tables with their cardinality (n-1, 1-1…) and whether they are optional, for one `version` (0.1.0) or every table.",
  permission: "data.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), version: VersionAsked.optional() }),
  output: diagramOutput,
  async run({ input, ctx }) {
    const { tables, domains } = await readTables(ctx, input.version);
    const short = (table: Table) => ({ id: table.id, title: table.title });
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
