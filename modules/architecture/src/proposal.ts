import type { DeliverableProposalDefinition, OperationContext } from "@koklo/kit";
import { architectureInstructions } from "./agent/instructions.ts";
import { architectureRuns } from "./db/tables.ts";
import { ADR_STATUSES, COMPONENT_KINDS } from "./domain/architecture.ts";

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

interface FunctionalList {
  readonly version: string | null;
  readonly groups: readonly { id: string; title: string; description?: string }[];
  readonly features: readonly { id: string; group: string; title: string; summary: string }[];
}

interface ItemsPage {
  readonly items: readonly {
    id: string;
    group: string | null;
    title: string;
    summary: string;
    cells: readonly string[];
  }[];
  readonly total: number;
  readonly pageSize: number;
}

interface DataDiagram {
  readonly domains: readonly { title: string; tables: readonly { id: string }[] }[];
  readonly ungrouped: readonly { id: string }[];
}

/** What Technical's list says of a role still to settle (`À trancher`), as its `cells` give it. */
export const OPEN_CHOICE = "technical.cell.open";
/** The most pages of a Technical section read (8 items a page). */
const MAX_PAGES = 6;

/** Every item of one section of the Technical deliverable, page by page, through `technical.items`. */
async function technicalItems(
  ctx: OperationContext,
  projectId: string,
  section: string,
): Promise<ItemsPage["items"]> {
  const items: ItemsPage["items"][number][] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const read = await ctx.call<ItemsPage>("technical.items", { projectId, section, page });
    items.push(...read.items);
    if (page * read.pageSize >= read.total) break;
  }
  return items;
}

/**
 * The technical stack, through `technical.items` when the Technical module is on (the person's own right to read it):
 * each role with its choice, then the settled choices Koklo writes one decision for, and the roles still to settle. None
 * where Technical is off or holds no choice yet.
 */
export async function stackSource(ctx: OperationContext, projectId: string): Promise<string[]> {
  try {
    const choices = await technicalItems(ctx, projectId, "stack");
    if (choices.length === 0) return [];
    const choiceOf = (row: (typeof choices)[number]) => row.cells[0] ?? "";
    const settled = choices.filter((row) => choiceOf(row) !== "" && choiceOf(row) !== OPEN_CHOICE);
    const open = choices.filter((row) => !settled.includes(row));
    return [
      [
        "# The technical stack",
        ...choices.map(
          (row) =>
            `- ${row.id} · ${row.title}${row.group ? ` (${row.group})` : ""}: ${settled.includes(row) ? choiceOf(row) : "still to settle"}${row.summary ? ` (${row.summary})` : ""}`,
        ),
        ...(settled.length > 0
          ? [
              "## The settled choices (one decision each)",
              ...settled.map((row) => `- ${row.id}: ${row.title} → ${choiceOf(row)}`),
            ]
          : []),
        ...(open.length > 0
          ? ["## Still to settle (no decision)", ...open.map((row) => `- ${row.id}: ${row.title}`)]
          : []),
      ].join("\n"),
    ];
  } catch {
    return [];
  }
}

/** The API's operations by zone, through `technical.items`: the flows' steps name the calls. None when unreadable. */
async function apiSource(ctx: OperationContext, projectId: string): Promise<string[]> {
  try {
    const operations = await technicalItems(ctx, projectId, "api");
    if (operations.length === 0) return [];
    return [
      `# The API\n${operations
        .map(
          (row) =>
            `- ${row.id} (${row.group ?? "no zone"}): ${row.title}${row.cells[0] ? ` · ${row.cells[0]}` : ""}${row.cells[1] ? ` · called by ${row.cells[1]}` : ""}`,
        )
        .join("\n")}`,
    ];
  } catch {
    return [];
  }
}

/** The data model's domains and tables, through `data.diagram` when the Data module is on. */
async function dataSource(ctx: OperationContext, projectId: string): Promise<string[]> {
  try {
    const diagram = await ctx.call<DataDiagram>("data.diagram", { projectId });
    const domains = [
      ...diagram.domains
        .filter((domain) => domain.tables.length > 0)
        .map((domain) => `- ${domain.title}: ${domain.tables.map((table) => table.id).join(", ")}`),
      ...(diagram.ungrouped.length > 0
        ? [`- In no domain: ${diagram.ungrouped.map((table) => table.id).join(", ")}`]
        : []),
    ];
    return domains.length === 0 ? [] : [`# The data model\n${domains.join("\n")}`];
  } catch {
    return [];
  }
}

/** The Functional spec of the current version, through `functional.list`: its groups and features, one line each. */
async function functionalSource(ctx: OperationContext, projectId: string): Promise<string[]> {
  try {
    const listed = await ctx.call<FunctionalList>("functional.list", {
      projectId,
      version: "current",
      pageSize: 100,
    });
    if (listed.features.length === 0) return [];
    const lines = listed.groups.flatMap((group) => {
      const features = listed.features.filter((feature) => feature.group === group.id);
      if (features.length === 0) return [];
      return [
        `## ${group.title}`,
        ...features.map((feature) => `- ${feature.id} ${feature.title}`),
      ];
    });
    return [
      `# The Functional spec${listed.version ? ` of version ${listed.version}` : ""}\n${lines.join("\n")}`,
    ];
  } catch {
    return [];
  }
}

/** A link or a step as Koklo writes it. */
const LINK_SCHEMA = {
  type: "object",
  properties: { to: { type: "string" }, label: { type: "string" }, async: { type: "boolean" } },
  required: ["to", "label", "async"],
  additionalProperties: false,
};
const ALTERNATIVE_SCHEMA = {
  type: "object",
  properties: { option: { type: "string" }, reason: { type: "string" } },
  required: ["option", "reason"],
  additionalProperties: false,
};
const STEP_SCHEMA = {
  type: "object",
  properties: {
    from: { type: "string" },
    to: { type: "string" },
    label: { type: "string" },
    async: { type: "boolean" },
  },
  required: ["from", "to", "label", "async"],
  additionalProperties: false,
};

/**
 * Koklo's proposal of the architecture (KO-1310): the Kit's helper asks, checks and writes; Architecture gives its
 * instructions, what Koklo reads (the stack and the API of Technical, the data model, the Functional spec) and how it
 * writes a component, a decision and a flow. "L'essentiel" holds at most 12 components, 10 decisions and 4 flows.
 */
export const architectureProposal: DeliverableProposalDefinition = {
  runs: architectureRuns,
  instructions: architectureInstructions,
  async sources(ctx, projectId) {
    const [stack, api, data, functional] = await Promise.all([
      stackSource(ctx, projectId),
      apiSource(ctx, projectId),
      dataSource(ctx, projectId),
      functionalSource(ctx, projectId),
    ]);
    return [...stack, ...api, ...data, ...functional];
  },
  kinds: {
    "architecture.component": {
      properties: {
        title: { type: "string" },
        // What it is, so the schema draws a person, a database or an outside service as such.
        kind: { type: "string", enum: [...COMPONENT_KINDS] },
        role: { type: "string" },
        technology: { type: "string" },
        links: { type: "array", items: LINK_SCHEMA },
      },
      required: ["title", "kind", "role", "technology", "links"],
      // An empty technology or label is left out before the checks.
      read: ({ technology, links, ...rest }) => ({
        ...rest,
        ...(text(technology) ? { technology: text(technology) } : {}),
        links: (Array.isArray(links) ? links : []).map((link: Record<string, unknown>) => ({
          to: text(link?.to),
          ...(text(link?.label) ? { label: text(link?.label) } : {}),
          ...(link?.async === true ? { async: true } : {}),
        })),
      }),
    },
    "architecture.adr": {
      properties: {
        title: { type: "string" },
        status: { type: "string", enum: [...ADR_STATUSES] },
        context: { type: "string" },
        decision: { type: "string" },
        consequences: { type: "string" },
        alternatives: { type: "array", items: ALTERNATIVE_SCHEMA },
        plain: { type: "string" },
      },
      required: ["title", "status", "context", "decision", "consequences", "alternatives", "plain"],
      // An empty list of options set aside or an empty plain sentence is left out.
      read: ({ alternatives, plain, ...rest }) => {
        const options = (Array.isArray(alternatives) ? alternatives : [])
          .map((item: Record<string, unknown>) => ({
            option: text(item?.option),
            reason: text(item?.reason),
          }))
          .filter((item) => item.option !== "");
        return {
          ...rest,
          ...(options.length > 0 ? { alternatives: options } : {}),
          ...(text(plain) ? { plain: text(plain) } : {}),
        };
      },
    },
    "architecture.flow": {
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        steps: { type: "array", items: STEP_SCHEMA },
      },
      required: ["title", "description", "steps"],
      read: ({ steps, ...rest }) => ({
        ...rest,
        steps: (Array.isArray(steps) ? steps : []).map((step: Record<string, unknown>) => ({
          from: text(step?.from),
          to: text(step?.to),
          label: text(step?.label),
          ...(step?.async === true ? { async: true } : {}),
        })),
      }),
    },
  },
  limits: {
    components: { essential: 12, complete: 30 },
    decisions: { essential: 10, complete: 20 },
    flows: { essential: 4, complete: 12 },
  },
};
