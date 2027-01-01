import type { DeliverableProposalDefinition, OperationContext } from "@koklo/kit";
import { technicalInstructions } from "./agent/instructions.ts";
import { technicalRuns } from "./db/tables.ts";
import { CHOICE_STATUSES } from "./domain/technical.ts";

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

interface FunctionalList {
  readonly version: string | null;
  readonly groups: readonly { id: string; title: string; description?: string }[];
  readonly features: readonly {
    id: string;
    group: string;
    title: string;
    summary: string;
    state: string;
  }[];
}

interface DataDiagram {
  readonly domains: readonly {
    title: string;
    description: string;
    tables: readonly { id: string; title: string }[];
  }[];
  readonly ungrouped: readonly { id: string; title: string }[];
  readonly links: readonly { from: string; to: string; cardinality: string }[];
}

/**
 * The Functional spec of the current version, through `functional.list` (the person's own right to read it): frozen when
 * the team froze it, else as it is being written. Its groups and features, one line each.
 */
async function functionalSource(ctx: OperationContext, projectId: string): Promise<string[]> {
  try {
    const listed = await ctx.call<FunctionalList>("functional.list", {
      projectId,
      version: "current",
      pageSize: 100,
    });
    if (listed.features.length === 0) return [];
    const frozen = listed.features.every((feature) => feature.state === "frozen");
    const lines = listed.groups.flatMap((group) => {
      const features = listed.features.filter((feature) => feature.group === group.id);
      if (features.length === 0) return [];
      return [
        `## ${group.title}${group.description ? ` · ${group.description}` : ""}`,
        ...features.map(
          (feature) =>
            `- ${feature.id} ${feature.title}${feature.summary ? `: ${feature.summary}` : ""}`,
        ),
      ];
    });
    return [
      `# The Functional spec${listed.version ? ` of version ${listed.version}` : ""} (${frozen ? "frozen" : "being written"})\n${lines.join("\n")}`,
    ];
  } catch {
    return [];
  }
}

/**
 * The data model, through `data.diagram` when the Data module is on: its domains and tables, then the links between
 * them. None where Data is off or holds no table yet.
 */
async function dataSource(ctx: OperationContext, projectId: string): Promise<string[]> {
  try {
    const diagram = await ctx.call<DataDiagram>("data.diagram", { projectId });
    const tables = (list: readonly { id: string; title: string }[]) =>
      list.map((table) => `${table.id} (${table.title})`).join(", ");
    const domains = [
      ...diagram.domains
        .filter((domain) => domain.tables.length > 0)
        .map(
          (domain) =>
            `## ${domain.title}${domain.description ? ` · ${domain.description}` : ""}\n- ${tables(domain.tables)}`,
        ),
      ...(diagram.ungrouped.length > 0 ? [`## In no domain\n- ${tables(diagram.ungrouped)}`] : []),
    ];
    if (domains.length === 0) return [];
    const links = diagram.links.map((link) => `- ${link.from} → ${link.to} (${link.cardinality})`);
    return [
      `# The data model\n${domains.join("\n")}${links.length > 0 ? `\n## Links\n${links.join("\n")}` : ""}`,
    ];
  } catch {
    return [];
  }
}

/**
 * The organization's defaults Koklo can read today: the language and the time zone its people work in (where the
 * servers and the real data should be). An organization's usual stack is not recorded yet (follow-up KO-1268).
 */
function organizationSource(ctx: OperationContext): string[] {
  return [`# The organization's defaults\n- Language: ${ctx.locale}\n- Time zone: ${ctx.timeZone}`];
}

/**
 * Koklo's proposal of the technique (KO-1308): the Kit's helper asks, checks and writes; Technical gives its
 * instructions, what Koklo reads (the Functional spec, the data model, the organization's defaults) and how it writes a
 * choice, a requirement and an environment. "L'essentiel" holds at most 10 choices, 6 requirements, 3 environments.
 */
export const technicalProposal: DeliverableProposalDefinition = {
  runs: technicalRuns,
  instructions: technicalInstructions,
  async sources(ctx, projectId) {
    const [functional, data] = await Promise.all([
      functionalSource(ctx, projectId),
      dataSource(ctx, projectId),
    ]);
    return [...functional, ...data, ...organizationSource(ctx)];
  },
  kinds: {
    "technical.choice": {
      properties: {
        role: { type: "string" },
        status: { type: "string", enum: [...CHOICE_STATUSES] },
        choice: { type: "string" },
        options: { type: "array", items: { type: "string" } },
        reason: { type: "string" },
      },
      required: ["role", "status", "choice", "options", "reason"],
      // The choice's own reason is `reason` in Koklo's answer (the Kit's `why` is why Koklo proposes it); an open role
      // names no choice, and an empty one is left out before the checks.
      read: ({ choice, options, reason, ...rest }) => ({
        ...rest,
        ...(text(choice) ? { choice: text(choice) } : {}),
        options: (Array.isArray(options) ? options : []).map(text).filter(Boolean),
        why: text(reason),
      }),
    },
    "technical.requirement": {
      properties: {
        title: { type: "string" },
        target: { type: "string" },
        statement: { type: "string" },
        verification: { type: "string" },
      },
      required: ["title", "target", "statement", "verification"],
      read: ({ verification, ...rest }) => ({
        ...rest,
        ...(text(verification) ? { verification: text(verification) } : {}),
      }),
    },
    "technical.environment": {
      properties: {
        title: { type: "string" },
        address: { type: "string" },
        deployment: { type: "string" },
        dataSet: { type: "string" },
        secrets: { type: "array", items: { type: "string" } },
        notes: { type: "string" },
      },
      required: ["title", "address", "deployment", "dataSet", "secrets", "notes"],
      read: ({ notes, ...rest }) => ({ ...rest, ...(text(notes) ? { notes: text(notes) } : {}) }),
    },
  },
  limits: {
    stack: { essential: 10, complete: 20 },
    requirements: { essential: 6, complete: 12 },
    environments: { essential: 3, complete: 5 },
  },
};
