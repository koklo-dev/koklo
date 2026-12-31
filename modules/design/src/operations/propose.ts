import { askKoklo, defineOperation, Invalid, NotFound, type OperationContext, z } from "@koklo/kit";
import { systemInstructions } from "../agent/instructions.ts";
import { designLogos } from "../db/tables.ts";
import { logoColorOf } from "../domain/logo-color.ts";
import {
  DRAFT_DEPTHS,
  DRAFT_SCHEMA,
  type Draft,
  type DraftDepth,
  type DraftSources,
  describeSystem,
  sourceTexts,
  systemOfDraft,
} from "../domain/proposal.ts";
import {
  type DesignSystem,
  SUPPORT_IDS,
  SUPPORT_PRIORITIES,
  SUPPORTS_KIND,
  type Support,
  SYSTEM_KIND,
} from "../domain/spec.ts";
import { message } from "../messages.ts";
import { SystemOut, systemOut } from "./read.ts";

const TypefaceIn = z.object({
  font: z.string().max(80),
  fallback: z.string().max(80).optional(),
  weight: z.number().int().min(100).max(900).optional(),
  phone: z.number().int().min(8).max(200).optional(),
  desktop: z.number().int().min(8).max(200).optional(),
  lineHeight: z.number().min(0.8).max(3).optional(),
});

/**
 * A design system written by the caller (Koklo in its conversation, a local agent over MCP): the same shape as what the
 * model answers on the screen, with the spec's lengths. The same rules apply to both (`systemOfDraft`).
 */
export const DraftIn = z.object({
  colors: z
    .array(
      z.object({
        name: z.string().max(60),
        value: z.string().regex(/^#[0-9a-fA-F]{6}$/),
        usage: z.string().max(200).optional(),
      }),
    )
    .min(2)
    .max(16),
  typography: z.object({ titles: TypefaceIn, text: TypefaceIn }),
  components: z
    .array(
      z.object({
        name: z.string().max(80),
        role: z.string().max(200).optional(),
        tokens: z.array(z.string().max(80)).max(20).optional(),
        states: z.array(z.string().max(40)).max(10).optional(),
      }),
    )
    .max(40)
    .optional(),
  supports: z
    .array(
      z.object({
        id: z.enum(SUPPORT_IDS),
        priority: z.enum(SUPPORT_PRIORITIES),
        width: z.number().int().min(240).max(3840).optional(),
        clientValidates: z.boolean().optional(),
      }),
    )
    .max(SUPPORT_IDS.length)
    .optional(),
  sample: z.object({ title: z.string().max(80), text: z.string().max(120) }).optional(),
  why: z.array(z.string().max(400)).max(10).optional(),
});

/** What the model answered, read loosely: the rules cut lengths and counts, so a long usage is shortened, not refused. */
const ModelDraft = z.object({
  colors: z
    .array(z.object({ name: z.string(), value: z.string(), usage: z.string().optional() }))
    .max(100),
  typography: z.object({
    titles: z.looseObject({ font: z.string() }),
    text: z.looseObject({ font: z.string() }),
  }),
  components: z
    .array(
      z.object({
        name: z.string(),
        role: z.string().optional(),
        tokens: z.array(z.string()).max(100).optional(),
        states: z.array(z.string()).max(100).optional(),
      }),
    )
    .max(100)
    .optional(),
  supports: z
    .array(
      z.object({
        id: z.string(),
        priority: z.string(),
        width: z.number().optional(),
        clientValidates: z.boolean().optional(),
      }),
    )
    .max(10)
    .optional(),
  sample: z.object({ title: z.string(), text: z.string() }).optional(),
  why: z.array(z.string()).max(100).optional(),
});

/** The single file of a kind (`design/system.yaml`), with its key and version for a write. */
async function held<T>(ctx: OperationContext, kind: string) {
  const [item] = await ctx.spec.list(kind);
  return item ? { key: item.key, version: item.version, data: item.data as T } : undefined;
}

/** A system the team accepted or the client validated is not replaced by a proposal (KO-703, KO-705 change it). */
function refuseSettled(system: DesignSystem | undefined) {
  if (system && system.state !== "proposed") {
    throw new Invalid({
      key: "design.error.notProposed",
      message: "The design system is accepted or validated: Koklo does not replace it.",
    });
  }
}

/** The idea's pages that hold text, through `idea.get` (the person's own right to read it); none when it cannot. */
async function ideaPages(ctx: OperationContext, projectId: string) {
  try {
    const idea = await ctx.call<{
      pages: { id: string; contentMd: string; dismissed: boolean }[];
    }>("idea.get", { projectId });
    const titles: Record<string, string> = {
      besoin: "Le besoin",
      "pour-qui": "Pour qui",
      objectifs: "Ce qui doit changer",
      perimetre: "Ce qui attendra",
      concurrence: "Concurrence",
    };
    return idea.pages
      .filter((page) => !page.dismissed && page.contentMd.trim() !== "")
      .map((page) => ({ title: titles[page.id] ?? page.id, text: page.contentMd }));
  } catch {
    return [];
  }
}

/** The features of the current version, through `functional.list`; none where the Functional spec cannot be read. */
async function versionFeatures(ctx: OperationContext, projectId: string) {
  try {
    const listed = await ctx.call<{
      version: string | null;
      features: { id: string; title: string; summary: string }[];
    }>("functional.list", { projectId, version: "current" });
    return {
      version: listed.version,
      features: listed.features.map(({ id, title, summary }) => ({ id, title, summary })),
    };
  } catch {
    return { version: null, features: [] };
  }
}

/** What Koklo reads: the idea, the features of the version, the logo's main colour, the supports already chosen. */
async function sourcesOf(ctx: OperationContext, projectId: string): Promise<DraftSources> {
  const [pages, listed, logos, supports, versions] = await Promise.all([
    ideaPages(ctx, projectId),
    versionFeatures(ctx, projectId),
    ctx.db.select(designLogos, { where: { projectId }, limit: 1 }),
    held<{ supports: Support[] }>(ctx, SUPPORTS_KIND),
    ctx.spec.versions(),
  ]);
  const current = versions.find((version) => version.current) ?? versions.at(-1);
  return {
    pages,
    version: listed.version ?? current?.number ?? null,
    features: listed.features,
    logoColor: await logoColorOf((logos[0] as { logo?: string } | undefined)?.logo),
    supports: supports?.data.supports ?? [],
  };
}

/** Who proposes: Koklo when the model wrote it or Koklo's own door calls; otherwise the person whose agent wrote it. */
function proposerOf(ctx: OperationContext, written: boolean): string {
  const { actor } = ctx;
  if (!written || actor.kind === "system") return "koklo";
  if (actor.kind === "agent" && actor.agentId === "koklo") return "koklo";
  return actor.userId;
}

interface Prepared {
  readonly draft: Draft;
  readonly by: string;
  readonly depth: DraftDepth;
  readonly basis: { readonly logo: boolean; readonly features: number };
  readonly notices: readonly string[];
}

export const proposeSystem = defineOperation({
  id: "design.proposeSystem",
  summary:
    "Koklo proposes the project's design system (design/system.yaml, state proposed) from the idea, the features of the current version, the client's logo colour and the supports already chosen: colours with their usage, a title font and a text font (free fonts only) with their sizes, the components the features need, the supports (written to design/supports.yaml when none are chosen yet), a typography sample and Koklo's reasons. Proportionate: depth `essential` (default: 5 colours, at most 8 components) or `complete`. `direction` is an optional sentence for another direction (\"plus sobre\"). A proposal already there is replaced (it stays in the spec's history); an accepted or validated system is not. On the screen and over MCP, Koklo writes it with the organization's AI. Koklo in its conversation (and a local agent that wants to) writes it itself and passes it as `system` (colors, typography, components, supports, sample, why).",
  permission: "design.write",
  effect: "write",
  asksKoklo: true,
  input: z.object({
    projectId: z.uuid(),
    direction: z.string().trim().max(300).default(""),
    depth: z.enum(DRAFT_DEPTHS).optional(),
    system: DraftIn.optional(),
  }),
  output: z.object({
    system: SystemOut,
    /** The supports were proposed with it (none were chosen yet). */
    supportsProposed: z.boolean(),
    /** Texts to read next to the proposal, in the person's language. */
    notices: z.array(z.string()),
  }),
  // The model's call runs here, before the write's transaction opens: it may take a minute.
  async prepare({ input, ctx }): Promise<Prepared> {
    const previous = (await held<DesignSystem>(ctx, SYSTEM_KIND))?.data;
    refuseSettled(previous);
    const depth = input.depth ?? "essential";
    const sources = await sourcesOf(ctx, input.projectId);
    const basis = { logo: sources.logoColor !== null, features: sources.features.length };
    if (input.system) {
      return { draft: input.system, by: proposerOf(ctx, true), depth, basis, notices: [] };
    }
    const outcome = await askKoklo(ctx, {
      module: "design",
      instructions: systemInstructions,
      schema: DRAFT_SCHEMA,
      request: input.direction,
      depth,
      sources: sourceTexts(sources),
      ...(previous ? { replaces: describeSystem(previous) } : {}),
    });
    if (outcome.status === "refused") {
      throw new Invalid({ key: outcome.messageKey, message: "An AI key was pasted" });
    }
    const parsed = ModelDraft.safeParse(outcome.output);
    if (!parsed.success) {
      throw new Invalid({
        key: "design.error.proposalInvalid",
        message: "Koklo's answer is not a design system.",
      });
    }
    return {
      draft: parsed.data as Draft,
      by: proposerOf(ctx, false),
      depth,
      basis,
      notices: outcome.notices.map((key) => ctx.t(key)),
    };
  },
  async run({ ctx, prepared }) {
    const { draft, by, depth, basis, notices } = prepared as Prepared;
    const current = await held<DesignSystem>(ctx, SYSTEM_KIND);
    // Read again in the write's transaction: someone may have accepted it while Koklo was writing.
    refuseSettled(current?.data);
    const result = systemOfDraft(draft, { depth, by, at: new Date().toISOString(), basis });
    if (!result.ok) {
      throw new Invalid({
        key: "design.error.proposalInvalid",
        message: `Koklo's design system was refused: ${result.reason}.`,
      });
    }
    const data = result.system as unknown as Record<string, unknown>;
    await ctx.spec.write(
      current
        ? { op: "update", kind: SYSTEM_KIND, key: current.key, baseVersion: current.version, data }
        : { op: "create", kind: SYSTEM_KIND, data },
    );
    // The supports come with the first proposal; once the team has some, they are its own (KO-706).
    const supportsProposed = result.supports.length > 0 && !(await held(ctx, SUPPORTS_KIND));
    if (supportsProposed) {
      await ctx.spec.write({
        op: "create",
        kind: SUPPORTS_KIND,
        data: { supports: result.supports },
      });
    }
    return { system: await systemOut(ctx, result.system), supportsProposed, notices: [...notices] };
  },
  log: () => message("design.log.systemProposed", {}),
});

export const dismissSystem = defineOperation({
  id: "design.dismissSystem",
  summary:
    'Sets aside the design system Koklo proposed ("Écarter"): design/system.yaml is removed and stays in the spec\'s history. Refused for a system the team accepted or the client validated.',
  permission: "design.write",
  effect: "write",
  input: z.object({ projectId: z.uuid() }),
  output: z.object({ dismissed: z.literal(true) }),
  async run({ ctx }) {
    const current = await held<DesignSystem>(ctx, SYSTEM_KIND);
    if (!current) throw new NotFound({ key: "design.error.noSystem", message: "No design system" });
    refuseSettled(current.data);
    await ctx.spec.write({
      op: "delete",
      kind: SYSTEM_KIND,
      key: current.key,
      baseVersion: current.version,
    });
    return { dismissed: true as const };
  },
  log: () => message("design.log.systemDismissed", {}),
});
