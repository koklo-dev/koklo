import { joinTrusted, type Trusted, trusted } from "@koklo/domain";
import { z } from "zod";
import type { KitSpecVersion, MessageRef, OperationContext } from "./context.ts";
import { Conflict, Forbidden, Invalid } from "./errors.ts";
import type { DeliverableMeasure } from "./framing.ts";
import { type AnyOperation, defineOperation } from "./operation.ts";
import { askKoklo } from "./proposal.ts";
import { reviewSheet } from "./review.ts";

/**
 * The plain-language summary of a deliverable (KO-1307), the same way for Data, Technical and Architecture: Koklo writes
 * it in the project's language, without jargon, in 2 to 6 points, when the deliverable is frozen or on request
 * (`<module>.writeSummary`, an `asksKoklo` write like the proposal of KO-1305); the team changes it in the window's
 * `summary` section (`<module>.updateSummary`); the client reads it in her `Votre projet` once a version holding the
 * frozen deliverable is handed to her (`<module>.clientSummary`, with `<module>.clientRead`). She validates nothing
 * there: her signature of the version covers it, and the deliverable declares no `validation` participation.
 */

export interface DeliverableSummaryDefinition {
  /**
   * What the module tells Koklo about its deliverable, in English (`Trusted`, in the module's `src/agent/`): what the
   * client cares about in it. The Kit adds the frame (plain words, 2 to 6 points, the shape of the answer).
   */
  readonly instructions: Trusted;
}

/** The points Koklo writes; the team may keep fewer (the format holds 1 to 6). */
export const SUMMARY_POINTS = { koklo: { min: 2, max: 6 }, team: { min: 1, max: 6 } } as const;
/** Who wrote a summary written by Koklo (`written_by: koklo`). */
export const SUMMARY_BY_KOKLO = "koklo";

/** One item of the deliverable as a version holds it, in the reader's language. */
export interface DeliverableContentItem {
  readonly id: string;
  readonly section: string;
  readonly title: string;
  readonly summary: string;
  readonly group: string | null;
  readonly sheet: z.output<typeof reviewSheet>;
}

/** What a version holds of the deliverable: its items, with their sections' and groups' titles, and what they count. */
export interface DeliverableContent {
  readonly sections: readonly { readonly id: string; readonly title: string }[];
  readonly groups: readonly { readonly id: string; readonly title: string }[];
  readonly items: readonly DeliverableContentItem[];
  readonly measures: readonly DeliverableMeasure[];
}

/** What the engine gives the summary: its ids, its permissions and what a version holds. */
export interface DeliverableSummaryEngine {
  readonly module: string;
  readonly deliverable: string;
  readonly read: string;
  readonly write: string;
  readonly clientRead: string;
  /** `<module>.summary`, the kind of `<root>/summary.yaml`. */
  readonly kind: string;
  /** What the version numbered holds (the current one for null), its sheets in the reader's language. */
  contentAt(ctx: OperationContext, number: string | null): Promise<DeliverableContent>;
  logOf(key: string, params: Record<string, string | number>): MessageRef;
}

const Line = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((value) => value.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim())
    .pipe(z.string().min(1).max(max));
const Point = z.object({ title: Line(120), text: Line(600) });
const SummaryText = (points: { readonly min: number; readonly max: number }) =>
  z.object({ lead: Line(600), points: z.array(Point).min(points.min).max(points.max) });

const SummaryOut = z.object({
  lead: z.string(),
  points: z.array(z.object({ title: z.string(), text: z.string() })),
  /** Written by Koklo (and not changed since); else by the team, `writtenBy` naming who. */
  byKoklo: z.boolean(),
  writtenBy: z.string(),
  at: z.string(),
  /** The file's version, given back as `baseVersion` to change it. */
  version: z.number().int().min(1),
});

const measureOut = z.object({ unit: z.string(), count: z.number().int().min(0) });

const summaryReadOutput = z.object({
  summary: SummaryOut.nullable(),
  /** The person may change it and ask Koklo to write it again (`<module>.write`). */
  canWrite: z.boolean(),
  /** The deliverable holds something to summarise. */
  hasContent: z.boolean(),
  /** The client reads it now: a version handed to her holds the deliverable frozen (and the summary exists). */
  shown: z.boolean(),
  /** The project's client's first name, for `Marie le lit dans Votre projet`; null when none can be read. */
  client: z.string().nullable(),
});
export type DeliverableSummaryRead = z.output<typeof summaryReadOutput>;

const clientOutput = z.object({
  /** Null while no version handed to her holds the deliverable frozen, or while it has no summary. */
  summary: z
    .object({
      lead: z.string(),
      points: z.array(z.object({ title: z.string(), text: z.string() })),
      byKoklo: z.boolean(),
      /** When the deliverable was frozen for her version; null where the platform does not say. */
      frozenAt: z.string().nullable(),
      /** What the team's document holds, counted (`6 tables`, `31 champs`). */
      measures: z.array(measureOut),
    })
    .nullable(),
  /**
   * The team's document, read only (`Voir le document complet`): its items as her version holds them, each with its
   * sheet in her language. Never the file, Koklo's reasons or the review. Empty while `summary` is null.
   */
  document: z.object({
    sections: z.array(z.object({ id: z.string(), title: z.string() })),
    items: z.array(
      z.object({
        id: z.string(),
        section: z.string(),
        title: z.string(),
        summary: z.string(),
        group: z.string().nullable(),
        sheet: reviewSheet,
      }),
    ),
  }),
});
export type DeliverableClientSummary = z.output<typeof clientOutput>;

/** The states of a version she was never handed, or that the team took back before handing it again. */
const BEFORE_HER = new Set(["ideas", "framing"]);

/**
 * The version the client reads (the Functional spec's rule, `clientVersionOf`, KO-507): the one waiting for her
 * validation, else the latest one she was handed; null while none was.
 */
export function clientVersionOf(versions: readonly KitSpecVersion[]): KitSpecVersion | null {
  const handed = versions.filter(
    (version) => Boolean(version.submitted) && !BEFORE_HER.has(version.state ?? "framing"),
  );
  return handed.find((version) => version.state === "with_client") ?? handed.at(-1) ?? null;
}

/** The version she reads holds the deliverable frozen (a signed version keeps it so). */
const frozenFor = (version: KitSpecVersion | null, deliverable: string) =>
  version !== null && version.deliverables?.[deliverable] === "frozen";

/** The frame of every summary, before the module's instructions (ADR 0011: no interpolation). */
const FRAME = trusted`You write the plain-language summary of one deliverable of a software project, for the client who ordered the product. She is not technical: she reads it for information and has nothing to validate in it.
Answer with one JSON object: "lead" is one sentence that says what the deliverable is about for her; "points" holds 2 to 6 points, each with a short "title" (a few words, such as "Ce qui est gardé") and a "text" of one or two sentences.
Use her words and the words of her trade, never a technical term (no table, field, API, stack, framework, server name or file), never a name from the code. Say what it means for her and her customers: what is kept, what is not, where, for how long, what she will see.
Say only what the deliverable given as data holds; never invent a provider, a duration or a place it does not state.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["lead", "points"],
  properties: {
    lead: { type: "string" },
    points: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "text"],
        properties: { title: { type: "string" }, text: { type: "string" } },
      },
    },
  },
} as const;

const personOf = (ctx: OperationContext): string | null =>
  ctx.actor.kind === "system" ? null : ctx.actor.userId;

/** The deliverable's content written out for Koklo, as data. */
function contentText(content: DeliverableContent): string {
  const sectionTitle = new Map(content.sections.map((section) => [section.id, section.title]));
  const groupTitle = new Map(content.groups.map((group) => [group.id, group.title]));
  const lines = content.items.map((item) => {
    const where = [
      sectionTitle.get(item.section) ?? item.section,
      item.group ? groupTitle.get(item.group) : null,
    ]
      .filter(Boolean)
      .join(" › ");
    const rows = item.sheet.rows.map((row) => `  ${row.label}: ${row.value}`);
    const table = item.sheet.table
      ? [
          `  ${item.sheet.table.columns.join(" | ")}`,
          ...item.sheet.table.rows.map((cells) => `  ${cells.join(" | ")}`),
        ]
      : [];
    return [
      `- ${item.title} (${where})${item.summary ? `: ${item.summary}` : ""}`,
      ...rows,
      ...table,
    ].join("\n");
  });
  return `# The deliverable\n${lines.join("\n")}`;
}

/**
 * `<module>.summary`, `.writeSummary`, `.updateSummary` and `.clientSummary` for a deliverable whose sections hold a
 * `summary` (the section Marie reads).
 */
export function deliverableSummaryOperations(
  engine: DeliverableSummaryEngine,
  definition: DeliverableSummaryDefinition,
): readonly AnyOperation[] {
  const { module, deliverable, kind } = engine;

  async function stored(ctx: OperationContext) {
    const [element] = await ctx.spec.list(kind);
    if (!element) return null;
    const parsed = SummaryText(SUMMARY_POINTS.team).safeParse(element.data);
    if (!parsed.success) return null;
    const writtenBy = typeof element.data.writtenBy === "string" ? element.data.writtenBy : "";
    return {
      lead: parsed.data.lead,
      points: parsed.data.points,
      byKoklo: writtenBy === SUMMARY_BY_KOKLO,
      writtenBy,
      at: typeof element.data.at === "string" ? element.data.at : "",
      version: element.version,
    };
  }

  /** The project's client's first name, from the project's people; null when none can be read. */
  async function clientName(ctx: OperationContext): Promise<string | null> {
    if (!ctx.projectId) return null;
    try {
      const { clients } = await ctx.call<{ clients: { name: string; role: string | null }[] }>(
        "projects.people",
        { projectId: ctx.projectId },
      );
      const client = clients.find((person) => person.role !== "business") ?? clients[0];
      return client?.name.trim().split(/\s+/)[0] || null;
    } catch {
      return null;
    }
  }

  async function nameOf(ctx: OperationContext): Promise<string> {
    const id = personOf(ctx);
    if (!id) return SUMMARY_BY_KOKLO;
    return (await ctx.people.names([id])).get(id) ?? id;
  }

  /** Writes the summary file, creating it the first time. */
  async function save(
    ctx: OperationContext,
    text: { lead: string; points: readonly { title: string; text: string }[] },
    writtenBy: string,
    baseVersion?: number | null,
  ) {
    await ctx.spec.lock();
    const [element] = await ctx.spec.list(kind);
    const data = {
      lead: text.lead,
      points: text.points.map((point) => ({ title: point.title, text: point.text })),
      writtenBy,
      at: new Date().toISOString(),
    };
    if (!element) {
      await ctx.spec.write({ op: "create", kind, data });
      return;
    }
    if (baseVersion !== undefined && baseVersion !== element.version) {
      throw new Conflict({ key: "kit.error.editedMeanwhile", message: "Edited meanwhile" });
    }
    await ctx.spec.write({
      op: "update",
      kind,
      key: "summary",
      baseVersion: element.version,
      data,
    });
  }

  async function readFor(ctx: OperationContext): Promise<DeliverableSummaryRead> {
    const [summary, canWrite, content, versions, client] = await Promise.all([
      stored(ctx),
      ctx.can(engine.write),
      engine.contentAt(ctx, null),
      ctx.spec.versions(),
      clientName(ctx),
    ]);
    return {
      summary,
      canWrite,
      hasContent: content.items.length > 0,
      shown: summary !== null && frozenFor(clientVersionOf(versions), deliverable),
      client,
    };
  }

  const summary = defineOperation({
    id: `${module}.summary`,
    summary: `Gives the plain-language summary of the ${module} deliverable that the client reads in her "Votre projet" (KO-1307): its lead and its points (title, text), whether Koklo wrote it (and not changed since) or who of the team changed it last, and when; null while it was never written. Also says whether the person may change it, whether the deliverable holds something to summarise, whether the client reads it now (a version handed to her holds the deliverable frozen) and the client's first name.`,
    permission: engine.read,
    effect: "read",
    input: z.object({ projectId: z.uuid() }),
    output: summaryReadOutput,
    run: ({ ctx }) => readFor(ctx),
  });

  interface Prepared {
    readonly text: { lead: string; points: { title: string; text: string }[] };
    readonly by: string;
  }

  const writeSummary = defineOperation({
    id: `${module}.writeSummary`,
    summary: `Koklo writes (or writes again: "Réécrire le résumé") the plain-language summary of the ${module} deliverable that the client reads for information (KO-1307): in the project's language, without jargon, a lead and 2 to 6 points, from what the current version holds. It replaces the summary there was. Refused while the deliverable holds nothing. On the screen and over MCP, Koklo writes it with the organization's AI, when the deliverable is frozen or on request; Koklo in its conversation (and a local agent that wants to) writes it itself and passes it as \`summary\` (lead, points with title and text).`,
    permission: engine.write,
    effect: "write",
    asksKoklo: true,
    input: z.object({
      projectId: z.uuid(),
      instruction: z.string().trim().max(300).default(""),
      summary: z
        .object({
          lead: z.string().max(1200),
          points: z
            .array(z.object({ title: z.string().max(240), text: z.string().max(1200) }))
            .max(12),
        })
        .optional(),
    }),
    output: summaryReadOutput,
    // The model's call runs here, before the write's transaction opens.
    async prepare({ input, ctx }): Promise<Prepared> {
      const content = await engine.contentAt(ctx, null);
      if (content.items.length === 0) {
        throw new Invalid({
          key: "kit.deliverable.summary.error.empty",
          message: `The ${module} deliverable holds nothing to summarise`,
        });
      }
      const checked = (raw: unknown) => {
        const parsed = SummaryText(SUMMARY_POINTS.koklo).safeParse(raw);
        if (!parsed.success) {
          throw new Invalid({
            key: "kit.deliverable.summary.error.badAnswer",
            message: `The summary must hold a lead and ${SUMMARY_POINTS.koklo.min} to ${SUMMARY_POINTS.koklo.max} points: ${z.prettifyError(parsed.error)}`,
            cause: parsed.error,
          });
        }
        return parsed.data;
      };
      if (input.summary) {
        // Koklo's own door, or a local agent: the summary is written already.
        const koklo =
          ctx.actor.kind === "system" ||
          (ctx.actor.kind === "agent" && ctx.actor.agentId === "koklo");
        return { text: checked(input.summary), by: koklo ? SUMMARY_BY_KOKLO : await nameOf(ctx) };
      }
      const outcome = await askKoklo(ctx, {
        module,
        instructions: joinTrusted(FRAME, definition.instructions),
        schema: SCHEMA,
        request: input.instruction,
        sources: [contentText(content)],
      });
      if (outcome.status === "refused") {
        throw new Invalid({ key: outcome.messageKey, message: "An AI key was pasted" });
      }
      return { text: checked(outcome.output), by: SUMMARY_BY_KOKLO };
    },
    async run({ ctx, prepared }) {
      const { text, by } = prepared as Prepared;
      await save(ctx, text, by);
      return readFor(ctx);
    },
    log: () => engine.logOf("summaryWritten", {}),
  });

  const updateSummary = defineOperation({
    id: `${module}.updateSummary`,
    summary: `Changes the plain-language summary of the ${module} deliverable that the client reads (KO-1307), as the team writes it: its lead and 1 to 6 points (title, text), replacing them all. \`baseVersion\` is the summary's version as read (\`${module}.summary\`), null to write the first one. It then says the team wrote it.`,
    permission: engine.write,
    effect: "write",
    input: z.object({
      projectId: z.uuid(),
      lead: z.string().max(1200),
      points: z.array(z.object({ title: z.string().max(240), text: z.string().max(1200) })).max(12),
      baseVersion: z.number().int().min(1).nullable(),
    }),
    output: summaryReadOutput,
    async run({ input, ctx }) {
      if (ctx.actor.kind === "system") {
        throw new Forbidden({ message: "The team's summary is written by a person." });
      }
      const parsed = SummaryText(SUMMARY_POINTS.team).safeParse(input);
      if (!parsed.success) {
        throw new Invalid({
          key: "kit.deliverable.summary.error.invalid",
          message: z.prettifyError(parsed.error),
          cause: parsed.error,
        });
      }
      await save(ctx, parsed.data, await nameOf(ctx), input.baseVersion);
      return readFor(ctx);
    },
    log: () => engine.logOf("summaryUpdated", {}),
  });

  const clientSummary = defineOperation({
    id: `${module}.clientSummary`,
    summary: `What the client reads of the ${module} deliverable in her "Votre projet" (KO-1307), for information only (her signature of the version covers it, she validates nothing here): once a version handed to her holds the deliverable frozen, its plain-language summary (lead, points with title and text, whether Koklo wrote it), when it was frozen and what the team's document holds counted; and the document itself, read only, as her version holds it (each item's title, its line and its sheet in her language; never the file, Koklo's reasons or the review). Null and empty before.`,
    permission: engine.clientRead,
    effect: "read",
    input: z.object({ projectId: z.uuid() }),
    output: clientOutput,
    async run({ ctx }) {
      const nothing = { summary: null, document: { sections: [], items: [] } };
      const version = clientVersionOf(await ctx.spec.versions());
      if (!version || !frozenFor(version, deliverable)) return nothing;
      const text = await stored(ctx);
      if (!text) return nothing;
      const content = await engine.contentAt(ctx, version.number);
      return {
        summary: {
          lead: text.lead,
          points: text.points,
          byKoklo: text.byKoklo,
          frozenAt: version.deliverablesAt?.[deliverable] ?? null,
          measures: content.measures.map((measure) => ({ ...measure })),
        },
        document: {
          sections: content.sections.map((section) => ({ ...section })),
          items: content.items.map((item) => ({ ...item })),
        },
      };
    },
  });

  return [summary, writeSummary, updateSummary, clientSummary];
}
