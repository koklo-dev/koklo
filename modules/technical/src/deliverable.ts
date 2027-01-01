import { defineDeliverable } from "@koklo/kit";
import { technicalSummaryInstructions } from "./agent/summary.ts";
import {
  OPERATION_ID,
  type OperationField,
  OperationInput,
  operationKey,
} from "./domain/operations.ts";
import {
  ChoiceInput,
  checkSecretNames,
  choiceKey,
  EnvironmentInput,
  RequirementInput,
  requirementKey,
} from "./domain/technical.ts";
import { technicalProposal } from "./proposal.ts";

/** The spec kinds of the Technical deliverable (`core/spec-format`, KO-1301). */
export const CHOICE_KIND = "technical.choice";
export const OPERATION_KIND = "technical.operation";
export const REQUIREMENT_KIND = "technical.requirement";
export const ENVIRONMENT_KIND = "technical.environment";
export const GROUP_KIND = "technical.group";
export const SUMMARY_KIND = "technical.summary";

/**
 * The sections of the Technical app (boards FinTechnique*): the stack by role, the API by zone (KO-1309, each
 * operation with its generated contract), the requirements by category, the environments, the client's summary.
 */
export const TECHNICAL_SECTIONS = {
  stack: "stack",
  api: "api",
  requirements: "requirements",
  environments: "environments",
  summary: "summary",
} as const;

const text = (value: unknown) => (typeof value === "string" ? value : "");
const list = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
const optionalRow = (label: string, value: unknown) =>
  text(value) === "" ? [] : [{ label, value: text(value) }];

/** What a choice shows under `Choix`: the choice, or `À trancher` while it is open. */
const choiceCell = (data: Readonly<Record<string, unknown>>) =>
  data.status === "open" || text(data.choice) === "" ? "technical.cell.open" : text(data.choice);

/** What an operation's sheet says of its access: it reads the data, writes it, or runs inside the site. */
const accessCell = (data: Readonly<Record<string, unknown>>) =>
  data.access === "read" || data.access === "write" || data.access === "internal"
    ? `technical.access.${data.access}`
    : "";

const fieldsOf = (value: unknown): OperationField[] =>
  Array.isArray(value)
    ? value.filter(
        (field): field is OperationField =>
          typeof field === "object" && field !== null && typeof field.name === "string",
      )
    : [];

/** A field's row in an operation's table: `→ rendez_vous.creneau_id` for a Data field (the accent), else its type. */
const fieldRow = (direction: string, field: OperationField) => [
  field.name,
  direction,
  field.field ? `→ ${field.field}` : (field.type ?? ""),
  field.required === false ? "technical.value.no" : "technical.value.yes",
  field.note ?? "",
];

/**
 * The Technical deliverable on the Kit's engine (KO-1302): the stack's choices grouped by role (`tech/groups.yaml`,
 * section `stack`: Interface, Serveur, Données, Services externes), the API's operations by zone (section `api`), the
 * requirements by category (Performance,
 * Disponibilité, Accessibilité), the environments in one flat list, and the client's summary. The engine gives the
 * generated operations (`technical.overview`, `technical.items`…) with `technical.read` and `technical.write`, the
 * Review, Versions and Framing participations, Koklo's proposal (`technical.propose`) and the summary's operations.
 */
export const technicalDeliverable = defineDeliverable({
  module: "technical",
  deliverable: "technical",
  sections: [
    {
      id: TECHNICAL_SECTIONS.stack,
      kind: "list",
      title: "technical.section.stack",
      item: CHOICE_KIND,
    },
    // The API by zone (KO-1309): Créneaux, Rendez-vous, Paiement, Salon.
    {
      id: TECHNICAL_SECTIONS.api,
      kind: "list",
      title: "technical.section.api",
      item: OPERATION_KIND,
    },
    {
      id: TECHNICAL_SECTIONS.requirements,
      kind: "list",
      title: "technical.section.requirements",
      item: REQUIREMENT_KIND,
    },
    {
      id: TECHNICAL_SECTIONS.environments,
      kind: "list",
      title: "technical.section.environments",
      item: ENVIRONMENT_KIND,
      flat: true,
    },
    // `Résumé pour le client` (KO-1307): what the client reads, for information, in her `Votre projet`.
    { id: TECHNICAL_SECTIONS.summary, kind: "summary", title: "technical.section.summary" },
  ],
  items: [
    {
      kind: CHOICE_KIND,
      unit: "choice",
      input: ChoiceInput,
      titleField: "role",
      summaryField: "why",
      keyOf: choiceKey,
      sheet: (data, { group }) => [
        { label: "technical.sheet.group", value: group ?? text(data.group) },
        { label: "technical.sheet.choice", value: choiceCell(data) },
        ...optionalRow("technical.sheet.why", data.why),
        ...(list(data.options).length > 0
          ? [{ label: "technical.sheet.options", value: list(data.options).join(", ") }]
          : []),
      ],
      // The window's column `Choix`: the choice, or `À trancher`.
      cells: (data) => [choiceCell(data)],
    },
    {
      kind: OPERATION_KIND,
      unit: "operation",
      input: OperationInput,
      titleField: "title",
      keyOf: operationKey,
      // Koklo's `rdv.create` is kept: an operation's key is `<zone>.<verb>`.
      keyPattern: OPERATION_ID,
      // The zone, the call, who calls it and whether it reads or writes; its contract and checks come from
      // `technical.contract`, which reads Data.
      sheet: (data, { group }) => [
        { label: "technical.sheet.zone", value: group ?? text(data.group) },
        ...optionalRow("technical.sheet.call", data.call),
        { label: "technical.sheet.who", value: text(data.who) },
        { label: "technical.sheet.access", value: accessCell(data) },
        ...(list(data.features).length > 0
          ? [{ label: "technical.sheet.features", value: list(data.features).join(", ") }]
          : []),
      ],
      table: (data) => {
        const rows = [
          ...fieldsOf(data.input).map((field) => fieldRow("technical.direction.input", field)),
          ...fieldsOf(data.output).map((field) => fieldRow("technical.direction.output", field)),
        ];
        return rows.length === 0
          ? null
          : {
              title: "technical.sheet.fields",
              columns: [
                "technical.column.field",
                "technical.column.direction",
                "technical.column.data",
                "technical.column.required",
                "technical.column.note",
              ],
              rows,
            };
      },
      // The window's columns `Appel` and `Qui`.
      cells: (data) => [text(data.call), text(data.who)],
    },
    {
      kind: REQUIREMENT_KIND,
      unit: "requirement",
      input: RequirementInput,
      titleField: "title",
      summaryField: "target",
      keyOf: requirementKey,
      sheet: (data, { group }) => [
        { label: "technical.sheet.category", value: group ?? text(data.group) },
        { label: "technical.sheet.target", value: text(data.target) },
        ...optionalRow("technical.sheet.statement", data.statement),
        ...optionalRow("technical.sheet.verification", data.verification),
      ],
      // The window's column `Mesure`.
      cells: (data) => [text(data.target)],
    },
    {
      kind: ENVIRONMENT_KIND,
      unit: "environment",
      input: EnvironmentInput,
      titleField: "title",
      summaryField: "address",
      // Its secrets are names, never values (a value anywhere in the spec is refused by the host).
      check: (data) => checkSecretNames(data),
      sheet: (data) => [
        { label: "technical.sheet.address", value: text(data.address) },
        { label: "technical.sheet.deployment", value: text(data.deployment) },
        { label: "technical.sheet.dataSet", value: text(data.dataSet) },
        {
          label: "technical.sheet.secrets",
          value:
            list(data.secrets).length > 0
              ? list(data.secrets).join(", ")
              : "technical.sheet.noSecret",
        },
        ...optionalRow("technical.sheet.notes", data.notes),
      ],
      // The window's columns `Adresse` and `Mise en ligne`.
      cells: (data) => [text(data.address), text(data.deployment)],
    },
  ],
  // Koklo proposes the stack, the requirements and the environments in proportion: `technical.propose`,
  // `technical.proposal`, and the run table.
  proposal: technicalProposal,
  // Koklo writes the client's summary (KO-1307): `technical.summary`, `technical.writeSummary`,
  // `technical.updateSummary`, `technical.clientSummary`.
  summary: { instructions: technicalSummaryInstructions },
});
