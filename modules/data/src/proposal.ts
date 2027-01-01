import type { DeliverableProposalDefinition, OperationContext } from "@koklo/kit";
import { dataInstructions } from "./agent/instructions.ts";
import { dataRuns } from "./db/tables.ts";
import { DATA_CARDINALITIES, DATA_FIELD_TYPES } from "./domain/tables.ts";

/** Screens whose "data shown" Koklo reads, at most: the Design's list stays short in "L'essentiel". */
const MAX_SCREENS = 30;
const FEATURE_ID = /^(?:F|R)-\d{3}$/;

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

/** The idea's pages that hold text, through `idea.get`; none when it cannot be read. */
async function ideaSource(ctx: OperationContext, projectId: string): Promise<string[]> {
  try {
    const idea = await ctx.call<{
      pages: { id: string; contentMd: string; dismissed: boolean }[];
    }>("idea.get", { projectId });
    const pages = idea.pages.filter((page) => !page.dismissed && page.contentMd.trim() !== "");
    if (pages.length === 0) return [];
    return [`# The idea\n${pages.map((page) => `## ${page.id}\n${page.contentMd}`).join("\n\n")}`];
  } catch {
    return [];
  }
}

/**
 * The Design's screens with the data each one shows ("Données affichées"), through `design.screenList` and
 * `design.brief`; none where the Design module is off or holds no screen yet.
 */
async function designSource(ctx: OperationContext, projectId: string): Promise<string[]> {
  try {
    const list = await ctx.call<{ rows: { id: string; title: string; dismissed?: unknown }[] }>(
      "design.screenList",
      { projectId },
    );
    const screens = list.rows.filter((row) => !row.dismissed).slice(0, MAX_SCREENS);
    const lines = await Promise.all(
      screens.map(async (screen) => {
        const brief = await ctx
          .call<{ data: { fields: string[] } }>("design.brief", { projectId, screenId: screen.id })
          .catch(() => null);
        const fields = brief?.data.fields ?? [];
        return `- ${screen.id} ${screen.title}${fields.length > 0 ? `: ${fields.join(", ")}` : ""}`;
      }),
    );
    if (lines.length === 0) return [];
    return [`# The screens of the Design, with the data each one shows\n${lines.join("\n")}`];
  } catch {
    return [];
  }
}

const FIELD_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "type", "primary", "required", "note", "reference", "personal"],
  properties: {
    name: { type: "string" },
    type: { type: "string", enum: [...DATA_FIELD_TYPES] },
    primary: { type: "boolean" },
    required: { type: "boolean" },
    note: { type: "string" },
    reference: { type: "string" },
    personal: { type: "boolean" },
  },
} as const;

/** A field as Koklo wrote it, as the table's input reads it: an empty note or reference, and `primary: false`, left out. */
function fieldOf(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null) return {};
  const { primary, note, reference, ...rest } = raw as Record<string, unknown>;
  return {
    ...rest,
    ...(primary === true ? { primary: true } : {}),
    ...(text(note) ? { note: text(note) } : {}),
    ...(text(reference) ? { reference: text(reference) } : {}),
  };
}

/**
 * Koklo's proposal of the data model (KO-1305): the Kit's helper asks, checks and writes; Data gives its instructions,
 * what Koklo reads (the Functional spec, the idea, the Design's "data shown") and how it writes a table and a sample set.
 * "L'essentiel" holds at most 8 tables.
 */
export const dataProposal: DeliverableProposalDefinition = {
  runs: dataRuns,
  instructions: dataInstructions,
  async sources(ctx, projectId) {
    const [functional, idea, design] = await Promise.all([
      functionalSource(ctx, projectId),
      ideaSource(ctx, projectId),
      designSource(ctx, projectId),
    ]);
    return [...functional, ...idea, ...design];
  },
  kinds: {
    "data.table": {
      properties: {
        title: { type: "string" },
        role: { type: "string" },
        fields: { type: "array", items: FIELD_SCHEMA },
        relations: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["target", "cardinality"],
            properties: {
              target: { type: "string" },
              cardinality: { type: "string", enum: [...DATA_CARDINALITIES] },
            },
          },
        },
        sources: { type: "array", items: { type: "string" } },
      },
      required: ["title", "role", "fields", "relations", "sources"],
      read: ({ fields, relations, sources, ...rest }) => {
        const features = (Array.isArray(sources) ? sources : []).filter(
          (id): id is string => typeof id === "string" && FEATURE_ID.test(id),
        );
        return {
          ...rest,
          fields: (Array.isArray(fields) ? fields : []).map(fieldOf),
          relations: Array.isArray(relations) ? relations : [],
          ...(features.length > 0 ? { sources: [...new Set(features)] } : {}),
        };
      },
    },
    "data.sample": {
      properties: {
        title: { type: "string" },
        content: { type: "string" },
        purpose: { type: "string" },
        tables: { type: "array", items: { type: "string" } },
      },
      required: ["title", "content", "purpose", "tables"],
    },
  },
  limits: { tables: { essential: 8, complete: 30 }, samples: { essential: 3, complete: 6 } },
};
