import { defineDeliverableView } from "@koklo/shell";
import { DecisionPage } from "./decision-page.tsx";
import { ComponentChecks } from "./details.tsx";
import { FlowPage } from "./flow-page.tsx";

/**
 * How the Architecture app draws its deliverable in the engine's window (KO-1310, no board yet: KO-1252): the sections'
 * icons and words, the columns of its lists, the checks under a component's sheet and the sequence under a flow's.
 * Every text is a message key of the module.
 */
export const architectureView = defineDeliverableView({
  module: "architecture",
  deliverable: "architecture",
  title: "architecture.app.title",
  // Koklo's proposal dialog in Architecture's words.
  propose: {
    reads: "architecture.propose.reads",
    essential: "architecture.propose.essential",
    complete: "architecture.propose.complete",
    example: "architecture.propose.example",
  },
  // What the client reads in her `Votre projet`.
  client: {
    title: "architecture.client.title",
    group: "architecture.client.group",
    icon: "account_tree",
  },
  sections: [
    {
      id: "schema",
      icon: "schema",
      title: "architecture.section.schema",
      lead: "architecture.lead.schema",
      // The four layers drawn whole (board DaArchi); a component's sheet opens beside it.
      canvas: true,
    },
    {
      id: "components",
      icon: "widgets",
      title: "architecture.section.components",
      lead: "architecture.lead.components",
      tableTitle: "architecture.sheet.links",
      columns: [
        { label: "architecture.column.component", value: "title", kind: "name", width: "220px" },
        { label: "architecture.column.technology", value: 0, kind: "mono", width: "180px" },
        { label: "architecture.column.role", value: "summary" },
      ],
      // A component in no layer, a link to a component that does not exist.
      itemDetail: ComponentChecks,
    },
    {
      id: "decisions",
      icon: "gavel",
      title: "architecture.section.decisions",
      lead: "architecture.lead.decisions",
      columns: [
        { label: "architecture.column.adr", value: "id", kind: "mono", width: "110px" },
        { label: "architecture.column.decision", value: "title", kind: "name" },
        { label: "architecture.column.status", value: 0, width: "140px" },
      ],
      // The decision's own page (board DaArchiDecision).
      itemPage: DecisionPage,
      listItems: true,
    },
    {
      id: "flows",
      icon: "route",
      title: "architecture.section.flows",
      lead: "architecture.lead.flows",
      tableTitle: "architecture.sheet.steps",
      columns: [
        { label: "architecture.column.flow", value: "title", kind: "name" },
        { label: "architecture.column.description", value: "summary" },
        {
          label: "architecture.column.steps",
          value: 0,
          count: "architecture.cell.steps",
          width: "110px",
        },
      ],
      // The flow drawn as a sequence with its sheet beside it (boards DaArchiFlux, DaArchiFluxYaml).
      itemPage: FlowPage,
      listItems: true,
      canvas: true,
    },
    // `Résumé pour le client` (KO-1307): the window draws it (Koklo's summary, edited by the team).
    {
      id: "summary",
      icon: "description",
      title: "architecture.section.summary",
      lead: "architecture.lead.summary",
    },
  ],
});
