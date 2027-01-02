import { defineDeliverable } from "@koklo/kit";
import { architectureSummaryInstructions } from "./agent/summary.ts";
import {
  ADR_ID,
  AdrInput,
  adrKey,
  ComponentInput,
  checkLinks,
  checkSteps,
  FlowInput,
  linksOf,
  stepsOf,
} from "./domain/architecture.ts";
import { architectureProposal } from "./proposal.ts";

/** The spec kinds of the Architecture deliverable (`core/spec-format`, KO-1301). */
export const COMPONENT_KIND = "architecture.component";
export const ADR_KIND = "architecture.adr";
export const FLOW_KIND = "architecture.flow";
export const GROUP_KIND = "architecture.group";
export const SUMMARY_KIND = "architecture.summary";

/**
 * The sections of the Architecture app (no board yet, KO-1252): the schema, the components by layer, the decisions
 * (ADR), the flows, the client's summary.
 */
export const ARCHITECTURE_SECTIONS = {
  schema: "schema",
  components: "components",
  decisions: "decisions",
  flows: "flows",
  summary: "summary",
} as const;

const text = (value: unknown) => (typeof value === "string" ? value : "");
const optionalRow = (label: string, value: unknown) =>
  text(value) === "" ? [] : [{ label, value: text(value) }];
const modeCell = (async: boolean | undefined) =>
  async ? "architecture.mode.async" : "architecture.mode.sync";

/** What a decision's status says (`Acceptée`), a message key the window and the Review translate. */
const statusCell = (data: Readonly<Record<string, unknown>>) =>
  data.status === "accepted" || data.status === "superseded" || data.status === "proposed"
    ? `architecture.status.${data.status}`
    : "architecture.status.proposed";

/** The components a flow goes through, in the order they first appear (`clientes → reservation → api`). */
export const participantsOf = (data: Readonly<Record<string, unknown>>): string[] => [
  ...new Set(stepsOf(data).flatMap((step) => [step.from, step.to])),
];

/**
 * The Architecture deliverable on the Kit's engine (KO-1302): the schema draws the components by layer, the
 * components are grouped by layer (`architecture/groups.yaml`, section `components`: Utilisateurs, Applications,
 * Services, Données et services externes), the decisions (`ADR-nnn.md`) and the flows are flat lists, and the client reads a
 * summary. The engine gives the generated operations (`architecture.overview`, `architecture.items`…) with
 * `architecture.read` and `architecture.write`, the Review, Versions and Framing participations, Koklo's proposal
 * (`architecture.propose`) and the summary's operations.
 */
export const architectureDeliverable = defineDeliverable({
  module: "architecture",
  deliverable: "architecture",
  sections: [
    {
      id: ARCHITECTURE_SECTIONS.schema,
      kind: "diagram",
      title: "architecture.section.schema",
      item: COMPONENT_KIND,
    },
    {
      id: ARCHITECTURE_SECTIONS.components,
      kind: "list",
      title: "architecture.section.components",
      item: COMPONENT_KIND,
    },
    {
      id: ARCHITECTURE_SECTIONS.decisions,
      kind: "list",
      title: "architecture.section.decisions",
      item: ADR_KIND,
      flat: true,
    },
    {
      id: ARCHITECTURE_SECTIONS.flows,
      kind: "list",
      title: "architecture.section.flows",
      item: FLOW_KIND,
      flat: true,
    },
    // `Résumé pour le client` (KO-1307): what the client reads, for information, in her `Votre projet`.
    { id: ARCHITECTURE_SECTIONS.summary, kind: "summary", title: "architecture.section.summary" },
  ],
  items: [
    {
      kind: COMPONENT_KIND,
      unit: "component",
      input: ComponentInput,
      titleField: "title",
      summaryField: "role",
      // A link goes to a component that exists (itself included, or one proposed with it).
      async check(data, { key, keysOf }) {
        checkLinks(data, [key, ...(await keysOf(COMPONENT_KIND))]);
      },
      sheet: (data, { group }) => [
        // A component in no layer says so: the schema flags it.
        { label: "architecture.sheet.layer", value: group ?? "architecture.sheet.noLayer" },
        ...optionalRow("architecture.sheet.role", data.role),
        ...optionalRow("architecture.sheet.technology", data.technology),
      ],
      table: (data) => {
        const links = linksOf(data);
        return links.length === 0
          ? null
          : {
              title: "architecture.sheet.links",
              columns: [
                "architecture.column.to",
                "architecture.column.label",
                "architecture.column.mode",
              ],
              rows: links.map((link) => [`→ ${link.to}`, link.label ?? "", modeCell(link.async)]),
            };
      },
      // The window's column `Technologie`.
      cells: (data) => [text(data.technology)],
    },
    {
      kind: ADR_KIND,
      unit: "decision",
      input: AdrInput,
      titleField: "title",
      keyOf: adrKey,
      keyPattern: ADR_ID,
      sheet: (data) => [
        { label: "architecture.sheet.status", value: statusCell(data) },
        ...optionalRow("architecture.sheet.context", data.context),
        ...optionalRow("architecture.sheet.decision", data.decision),
        ...optionalRow("architecture.sheet.consequences", data.consequences),
        ...optionalRow("architecture.sheet.plain", data.plain),
      ],
      // The window's column `Statut`.
      cells: (data) => [statusCell(data)],
    },
    {
      kind: FLOW_KIND,
      unit: "flow",
      input: FlowInput,
      titleField: "title",
      summaryField: "description",
      // Every step goes from a component that exists to another (the old `rule8-architecture`).
      async check(data, { keysOf }) {
        checkSteps(data, await keysOf(COMPONENT_KIND));
      },
      sheet: (data) => [
        ...optionalRow("architecture.sheet.description", data.description),
        ...(participantsOf(data).length > 0
          ? [{ label: "architecture.sheet.participants", value: participantsOf(data).join(", ") }]
          : []),
      ],
      table: (data) => {
        const steps = stepsOf(data);
        return steps.length === 0
          ? null
          : {
              title: "architecture.sheet.steps",
              columns: [
                "architecture.column.step",
                "architecture.column.from",
                "architecture.column.to",
                "architecture.column.label",
                "architecture.column.mode",
              ],
              rows: steps.map((step, index) => [
                String(index + 1),
                step.from,
                `→ ${step.to}`,
                step.label,
                modeCell(step.async),
              ]),
            };
      },
      // The window's column `Étapes`, counted.
      cells: (data) => [String(stepsOf(data).length)],
    },
  ],
  // Koklo proposes the components, the decisions and the flows in proportion: `architecture.propose`,
  // `architecture.proposal`, and the run table.
  proposal: architectureProposal,
  // Koklo writes the client's summary (KO-1307): `architecture.summary`, `architecture.writeSummary`,
  // `architecture.updateSummary`, `architecture.clientSummary`.
  summary: { instructions: architectureSummaryInstructions },
});
