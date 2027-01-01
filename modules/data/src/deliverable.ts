import { defineDeliverable, Invalid } from "@koklo/kit";
import { dataSummaryInstructions } from "./agent/summary.ts";
import {
  type DataFieldInput,
  linkedTables,
  missingSampleTables,
  noteCell,
  referenceIssues,
  SampleInput,
  type StoredTable,
  TableInput,
  tableFields,
  typeCell,
} from "./domain/tables.ts";
import { dataProposal } from "./proposal.ts";

/** The spec kinds of the Data deliverable (`core/spec-format`, KO-1301). */
export const TABLE_KIND = "data.table";
export const SAMPLE_KIND = "data.sample";
export const GROUP_KIND = "data.group";
export const SUMMARY_KIND = "data.summary";

/** The sections of the Data app (boards FinDonnees*): the diagram, the tables by domain, the sample sets. */
export const DATA_SECTIONS = {
  diagram: "diagram",
  tables: "tables",
  samples: "samples",
  summary: "summary",
} as const;

const text = (value: unknown) => (typeof value === "string" ? value : "");
const tablesOf = (data: Readonly<Record<string, unknown>>) =>
  Array.isArray(data.tables) ? (data.tables as string[]) : [];

/**
 * The Data deliverable on the Kit's engine (KO-1302): its tables are grouped by domain (`data/groups.yaml`, section
 * `tables`), its sample sets are one flat list, and the diagram draws the tables. The engine gives the generated
 * operations (`data.overview`, `data.items`, `data.createItem`…), with `data.read` and `data.write`, and the Review,
 * Versions and Framing participations, Koklo's proposal (`data.propose`, KO-1305) and the client's summary (KO-1307).
 */
export const dataDeliverable = defineDeliverable({
  module: "data",
  deliverable: "data",
  sections: [
    { id: DATA_SECTIONS.diagram, kind: "diagram", title: "data.section.diagram", item: TABLE_KIND },
    { id: DATA_SECTIONS.tables, kind: "list", title: "data.section.tables", item: TABLE_KIND },
    {
      id: DATA_SECTIONS.samples,
      kind: "list",
      title: "data.section.samples",
      item: SAMPLE_KIND,
      flat: true,
    },
    // `Résumé pour le client` (KO-1307): what the client reads, for information, in her `Votre projet`.
    { id: DATA_SECTIONS.summary, kind: "summary", title: "data.section.summary" },
  ],
  items: [
    {
      kind: TABLE_KIND,
      unit: "table",
      input: TableInput,
      titleField: "title",
      summaryField: "role",
      // A field's reference and a relation's target name a table that exists: the save is refused with the field.
      async check(data, { key, keysOf }) {
        const [issue] = referenceIssues(data as StoredTable, await keysOf(TABLE_KIND), key);
        if (!issue) return;
        throw issue.kind === "field"
          ? new Invalid({
              key: "data.error.unknownReference",
              params: { field: issue.field, table: issue.table },
              message: `The field ${issue.field} names the table ${issue.table}, which does not exist`,
            })
          : new Invalid({
              key: "data.error.unknownRelation",
              params: { table: issue.table },
              message: `A relation names the table ${issue.table}, which does not exist`,
            });
      },
      sheet: (data, { group }) => {
        const linked = linkedTables(data as StoredTable);
        return [
          { label: "data.sheet.domain", value: group ?? text(data.group) },
          { label: "data.sheet.role", value: text(data.role) },
          {
            label: "data.sheet.linked",
            value: linked.length > 0 ? linked.join(", ") : "data.sheet.noLink",
          },
        ];
      },
      table: (data) => ({
        title: "data.sheet.fields",
        columns: [
          "data.column.field",
          "data.column.type",
          "data.column.required",
          "data.column.note",
        ],
        rows: tableFields(data as StoredTable).map((field: DataFieldInput) => [
          field.name,
          typeCell(field),
          field.required ? "data.value.yes" : "data.value.no",
          noteCell(field),
        ]),
      }),
      // `8` champs, then the linked tables: the window's columns Champs and Liée à.
      cells: (data) => {
        const linked = linkedTables(data as StoredTable);
        return [
          String(tableFields(data as StoredTable).length),
          linked.length > 0 ? linked.join(", ") : "data.cell.none",
        ];
      },
      measures: [{ unit: "field", count: (data) => tableFields(data as StoredTable).length }],
    },
    {
      kind: SAMPLE_KIND,
      unit: "sample",
      input: SampleInput,
      titleField: "title",
      summaryField: "content",
      // A sample set fills tables that exist.
      async check(data, { keysOf }) {
        const [missing] = missingSampleTables({ tables: tablesOf(data) }, await keysOf(TABLE_KIND));
        if (missing === undefined) return;
        throw new Invalid({
          key: "data.error.unknownSampleTable",
          params: { table: missing },
          message: `The sample set names the table ${missing}, which does not exist`,
        });
      },
      sheet: (data) => [
        { label: "data.sheet.content", value: text(data.content) },
        { label: "data.sheet.purpose", value: text(data.purpose) },
        ...(tablesOf(data).length > 0
          ? [{ label: "data.sheet.tables", value: tablesOf(data).join(", ") }]
          : []),
      ],
      cells: (data) => [text(data.purpose)],
    },
  ],
  // Koklo proposes the data model in proportion (KO-1305): `data.propose`, `data.proposal`, and the run table.
  proposal: dataProposal,
  // Koklo writes the client's summary (KO-1307): `data.summary`, `data.writeSummary`, `data.updateSummary`,
  // `data.clientSummary`.
  summary: { instructions: dataSummaryInstructions },
});
