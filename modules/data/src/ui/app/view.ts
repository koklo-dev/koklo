import { defineDeliverableView } from "@koklo/shell";

/**
 * How the Data app draws its deliverable in the engine's window (KO-1303, boards FinDonnees*): the sections' icons and
 * words, the columns of its lists. Every text is a message key of the module.
 */
export const dataView = defineDeliverableView({
  module: "data",
  deliverable: "data",
  title: "data.app.title",
  // Koklo's proposal dialog in Data's words (KO-1305).
  propose: {
    reads: "data.propose.reads",
    essential: "data.propose.essential",
    complete: "data.propose.complete",
    example: "data.propose.example",
  },
  sections: [
    { id: "diagram", icon: "schema", title: "data.section.diagram", lead: "data.lead.diagram" },
    {
      id: "tables",
      icon: "table_chart",
      title: "data.section.tables",
      lead: "data.lead.tables",
      tableTitle: "data.sheet.fields",
      create: "data.table.new",
      editable: true,
      columns: [
        { label: "data.column.table", value: "id", kind: "mono", width: "180px" },
        { label: "data.column.role", value: "summary" },
        { label: "data.column.fields", value: 0, count: "data.cell.fields", width: "110px" },
        { label: "data.column.linked", value: 1, width: "220px" },
      ],
    },
    {
      id: "samples",
      icon: "dataset",
      title: "data.section.samples",
      lead: "data.lead.samples",
      columns: [
        { label: "data.column.sample", value: "title", kind: "name" },
        { label: "data.column.content", value: "summary" },
        { label: "data.column.purpose", value: 0, width: "200px" },
      ],
    },
  ],
});
