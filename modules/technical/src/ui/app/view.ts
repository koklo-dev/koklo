import { defineDeliverableView } from "@koklo/shell";

/**
 * How the Technical app draws its deliverable in the engine's window (KO-1308, boards FinTechnique and
 * FinTechniqueEnv): the sections' icons and words, the columns of its lists. Every text is a message key of the module.
 */
export const technicalView = defineDeliverableView({
  module: "technical",
  deliverable: "technical",
  title: "technical.app.title",
  // Koklo's proposal dialog in Technical's words.
  propose: {
    reads: "technical.propose.reads",
    essential: "technical.propose.essential",
    complete: "technical.propose.complete",
    example: "technical.propose.example",
  },
  // What the client reads in her `Votre projet` (board FinMarieTechnique).
  client: { title: "technical.client.title", group: "technical.client.group", icon: "terminal" },
  sections: [
    {
      id: "stack",
      icon: "layers",
      title: "technical.section.stack",
      lead: "technical.lead.stack",
      columns: [
        { label: "technical.column.role", value: "title", kind: "name" },
        { label: "technical.column.choice", value: 0, width: "200px" },
        { label: "technical.column.why", value: "summary" },
      ],
    },
    {
      id: "requirements",
      icon: "rule",
      title: "technical.section.requirements",
      lead: "technical.lead.requirements",
      columns: [
        { label: "technical.column.requirement", value: "title", kind: "name" },
        { label: "technical.column.target", value: 0, width: "220px" },
      ],
    },
    {
      id: "environments",
      icon: "dns",
      title: "technical.section.environments",
      lead: "technical.lead.environments",
      columns: [
        { label: "technical.column.environment", value: "title", kind: "name", width: "200px" },
        { label: "technical.column.address", value: 0, kind: "mono" },
        { label: "technical.column.deployment", value: 1 },
      ],
    },
    // `Résumé pour le client` (KO-1307): the window draws it (Koklo's summary, edited by the team).
    {
      id: "summary",
      icon: "description",
      title: "technical.section.summary",
      lead: "technical.lead.summary",
    },
  ],
});
