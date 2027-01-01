import { slugOf } from "@koklo/domain";
import { z } from "zod";
import type { AppRoute, LoadComponent } from "./app.ts";
import type {
  KitSpecEvolution,
  KitSpecItem,
  KitSpecVersion,
  MessageRef,
  OperationContext,
} from "./context.ts";
import {
  type DeliverableProposalDefinition,
  deliverableProposalOperations,
} from "./deliverable-proposal.ts";
import { deliverableRunWriting } from "./deliverable-runs.ts";
import {
  type DeliverableContent,
  type DeliverableSummaryDefinition,
  deliverableSummaryOperations,
} from "./deliverable-summary.ts";
import type { DeliverableUnit } from "./deliverables.ts";
import { Conflict, Invalid, NotFound } from "./errors.ts";
import {
  type DeliverableMeasure,
  defineFramingState,
  type FramingParticipation,
  framingStateOutput,
} from "./framing.ts";
import { type AnyOperation, defineOperation } from "./operation.ts";
import {
  defineReviewAcceptGroup,
  defineReviewAcceptProposal,
  defineReviewDismissProposal,
  defineReviewGroups,
  defineReviewProposal,
  defineReviewSummary,
  type ReviewableDeliverable,
  type ReviewParticipation,
  type ReviewSheet,
  reviewSheet,
} from "./review.ts";
import {
  type VersionChangesParticipation,
  type VersionDiffChange,
  type VersionDiffLine,
  versionDiffInput,
  versionDiffOutput,
} from "./version-changes.ts";

/**
 * A deliverable declared once (KO-1302, ADR 0004): Data, Technical and Architecture, then Security and Quality, store
 * groups and items the same way (`core/spec-format`, KO-1301), so the Kit generates their operations and their
 * participations from what each module declares: its sections, its item kinds, and how an item reads (title, sheet,
 * table, counts). A module imports only the Kit, so the engine is here and each module brings only its own pieces.
 *
 * Every generated operation is a Kit operation, served on the three doors with the module's `<module>.read` and
 * `<module>.write`: `overview`, `groups`, `items` (8 a page), `item`, `createItem`, `updateItem`, `moveItem`,
 * `deleteItem`, `createGroup`, `updateGroup`, `deleteGroup`, the Review's six, `diff` (the Versions' part) and
 * `framingState` (the Framing folder's).
 */

/** A section's kind: groups then items (`list`), a drawing (`diagram`), or what the client reads (`summary`). */
export const DELIVERABLE_SECTION_KINDS = ["list", "diagram", "summary"] as const;
/** Kept for Security's rights and Quality's coverage (sprint 15): refused until then. */
export const RESERVED_SECTION_KINDS = ["matrix", "coverage"] as const;
export type DeliverableSectionKind = (typeof DELIVERABLE_SECTION_KINDS)[number];

/** Items a page of a section's list shows (Jo's rule: a short paginated list, then a detail page). */
export const DELIVERABLE_PAGE_SIZE = 8;
/** Proposals a page of the Review shows, as the Review pages every deliverable. */
const REVIEW_PAGE_SIZE = 10;

/** A message key (`data.type.timestamp`): lower case words joined by dots. */
const MESSAGE_KEY = /^[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+$/;

type ItemData = Readonly<Record<string, unknown>>;

/** One row of an item's sheet: a label (a message key of the module) and its value. */
export interface DeliverableSheetRow {
  readonly label: string;
  readonly value: string;
}

/** An item's table (a data table's fields): column labels (message keys of the module), then rows of cells. */
export interface DeliverableTable {
  /** Its heading (`Champs`), a message key of the module: the Review says it above the table (KO-1306). */
  readonly title?: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface DeliverableItemDefinition {
  /** The spec kind, `<module>.<item>` (`data.table`), as `core/spec-format` declares its file. */
  readonly kind: string;
  /** The word its items are counted in ("6 tables"). */
  readonly unit: DeliverableUnit;
  /**
   * What a person writes of an item, checked before the codec checks the whole element (malformed data is refused
   * field by field). Left out, the codec alone checks it.
   */
  readonly input?: z.ZodType<Record<string, unknown>>;
  /** The field that holds its title (`title`): the Review's `Modifier` writes it. */
  readonly titleField?: string;
  /** The field that holds its second line (`role`), if it has one: the Review's `Modifier` writes it. */
  readonly summaryField?: string;
  /** Its title; by default its `titleField`, else its id. */
  title?(data: ItemData): string;
  /** Its second line in lists; by default its `summaryField`, else nothing. */
  summary?(data: ItemData): string;
  /**
   * Its sheet's rows, as the item's page, the Review and the diff show it. `context.group` is the title of its group
   * (`Réservations`), null while it is in none.
   */
  sheet?(data: ItemData, context: DeliverableSheetContext): readonly DeliverableSheetRow[];
  /** Its table, when it holds one (a data table's fields). */
  table?(data: ItemData): DeliverableTable | null;
  /**
   * The other cells of its row in the section's list, in the order the window's columns name them (a data table's
   * `8 champs` and `clientes, creneaux`): the window shows its id, title and summary itself.
   */
  cells?(data: ItemData): readonly string[];
  /** What else it holds, counted with the items: `{ unit: "field", count: (table) => table.fields.length }`. */
  readonly measures?: readonly {
    readonly unit: DeliverableUnit;
    count(data: ItemData): number;
  }[];
  /**
   * The key of a new item, from what the person wrote and the keys already used (deleted ones included). By default
   * the `id` given, else its title in lower case words joined by `_` (`rendez_vous`), made unique with a number.
   */
  keyOf?(data: ItemData, used: readonly string[]): string;
  /**
   * The pattern of its keys, as its file's codec reads them (an API operation's `<zone>.<verb>`, KO-1309): a key Koklo
   * gives that matches it is kept. Lower case, digits, `_` and `-` by default.
   */
  readonly keyPattern?: RegExp;
  /**
   * What an item must agree with among the others, checked before it is written (a field's reference names an existing
   * table, KO-1304): throws an `Invalid` with the module's message to refuse the write. `key` is the item's own key;
   * `keysOf(kind)` the keys of the items of a kind that exist now (deleted ones left out).
   */
  check?(data: ItemData, context: DeliverableCheckContext): void | Promise<void>;
}

/** What an item's sheet is given besides its data. */
export interface DeliverableSheetContext {
  readonly group: string | null;
}

/** What an item kind's `check` may read of the other items. */
export interface DeliverableCheckContext {
  readonly key: string;
  keysOf(kind: string): Promise<readonly string[]>;
}

export interface DeliverableSectionDefinition {
  /** Lower case words joined by `-` (`tables`, `api`): its key in `<root>/groups.yaml` and in the window's path. */
  readonly id: string;
  readonly kind: DeliverableSectionKind | (typeof RESERVED_SECTION_KINDS)[number];
  /** Its name, a message key of the module: the Review and the diff say it where an item has no group. */
  readonly title: string;
  /** The item kind it lists (a `list`) or draws (a `diagram`, optional). */
  readonly item?: string;
  /** A `list` whose items are not in groups goes straight to its items. Default: grouped. */
  readonly flat?: boolean;
}

export interface DeliverableDefinition<ModuleId extends string> {
  readonly module: ModuleId;
  /** The deliverable of the framing folder it is (`data`). */
  readonly deliverable: ReviewableDeliverable;
  readonly sections: readonly DeliverableSectionDefinition[];
  readonly items: readonly DeliverableItemDefinition[];
  /** The groups file's kind; `<module>.group` by default (`groupsFormat` of `core/spec-format`). */
  readonly groupsKind?: string;
  /** The app its items open in (the diff's and the elements' `open`); the module's id by default. */
  readonly app?: string;
  /**
   * Koklo is writing the deliverable now (a run going on, KO-1305): freezing it waits. By default, the latest run of the
   * `proposal` is `writing`; never without a proposal.
   */
  writing?(ctx: OperationContext): Promise<boolean>;
  /**
   * Koklo proposes the deliverable (KO-1305): `<module>.propose` and `<module>.proposal` are generated from the module's
   * runs table (`defineDeliverableRuns`), instructions, sources and the JSON schema of its items.
   */
  readonly proposal?: DeliverableProposalDefinition;
  /**
   * The plain-language summary its client reads (KO-1307), drawn by its `summary` section: `<module>.summary`,
   * `.writeSummary` (Koklo writes it), `.updateSummary` (the team) and `.clientSummary` (the client, with
   * `<module>.clientRead`) are generated. Required by a `summary` section, refused without one.
   */
  readonly summary?: DeliverableSummaryDefinition;
}

export interface DeliverableEngine<ModuleId extends string> {
  readonly module: ModuleId;
  readonly deliverable: ReviewableDeliverable;
  /**
   * `<module>.read` and `<module>.write`, the permissions of every generated operation; and `<module>.clientRead`, the
   * client's read of the summary, for a deliverable with a `summary` section (KO-1307).
   */
  readonly permissions: readonly `${ModuleId}.${string}`[];
  /** The kinds the operations read and write: the groups file and the items. */
  readonly entities: readonly { readonly kind: string }[];
  readonly operations: readonly AnyOperation[];
  readonly review: ReviewParticipation;
  readonly versionChanges: VersionChangesParticipation;
  readonly framing: FramingParticipation;
}

// ---------------------------------------------------------------------------------------------------------------------
// Inputs and outputs.

const SECTION_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const GROUP_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VersionAsked = z.string().trim().max(32);
const VersionChoice = z
  .string()
  .trim()
  .regex(/^v?\d+\.\d+\.\d+$/, "A version number such as 0.2.0")
  .transform((value) => value.replace(/^v/, ""));
const SectionId = z.string().regex(SECTION_ID).max(40);
const GroupId = z.string().regex(GROUP_ID).max(80);
const ItemKey = z.string().min(1).max(80);
const BaseVersion = z.number().int().min(1);
const Title = z
  .string()
  .max(120)
  .transform((value) => value.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim())
  .pipe(z.string().min(1));
const Description = z
  .string()
  .max(500)
  .transform((value) => value.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim());
/** What a person writes of an item: its own fields, checked by the item's `input`, then by the codec. */
const ItemFields = z.record(z.string(), z.unknown());

const ItemState = z.enum(["to_review", "written", "frozen"]);
const DeliverableState = z.enum(["open", "frozen", "dismissed"]);

export const deliverableItemRow = z.object({
  /** Its key (`rendez_vous`). */
  id: z.string(),
  section: z.string(),
  /** Its group's id; null in a flat section or while it is in none. */
  group: z.string().nullable(),
  title: z.string(),
  summary: z.string(),
  /** Proposed by Koklo and not reviewed yet, written, or frozen (its version is signed or the deliverable frozen). */
  state: ItemState,
  /** The version it is planned for; null: later. */
  plannedFor: z.string().nullable(),
  /** The element's version, given back as `baseVersion` to change it. */
  version: z.number().int().min(1),
  /** Why Koklo proposed it; null when a person wrote it. */
  reason: z.string().nullable(),
  /** How a person reviewed Koklo's proposal; null while not reviewed, or for an item a person wrote. */
  reviewed: z.enum(["accepted", "modified"]).nullable(),
});
export type DeliverableItemRow = z.output<typeof deliverableItemRow>;

const groupOut = z.object({ id: z.string(), title: z.string(), description: z.string() });

const overviewOutput = z.object({
  /** The version counted (`0.1.0`); null when the project has none. */
  version: z.string().nullable(),
  /** What the version did with the deliverable: open, frozen (and when) or set aside; signed versions say so. */
  state: DeliverableState,
  frozenAt: z.string().nullable(),
  signed: z.boolean(),
  sections: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(DELIVERABLE_SECTION_KINDS),
      /** A list whose items are in no group: its page goes straight to them. */
      flat: z.boolean(),
      /** The word its items are counted in; null for a section without items. */
      unit: z.string().nullable(),
      items: z.number().int().min(0),
      groups: z.number().int().min(0),
      toReview: z.number().int().min(0),
    }),
  ),
  /** What it holds for the version, counted (`6 tables`, `31 champs`). */
  measures: framingStateOutput.shape.measures,
  items: z.number().int().min(0),
  toReview: z.number().int().min(0),
  /** The person may write it for this version (`<module>.write`, and the version is neither signed nor frozen). */
  canWrite: z.boolean(),
  /** Koklo can propose it (`<module>.propose` exists): the window offers it to whoever may write. */
  proposable: z.boolean(),
});

const groupsOutput = z.object({
  section: z.string(),
  groups: z.array(groupOut.extend({ count: z.number().int().min(0) })),
  /** Items in no group (all of them in a flat section). */
  ungrouped: z.number().int().min(0),
  total: z.number().int().min(0),
});

const itemsOutput = z.object({
  section: z.string(),
  group: groupOut.nullable(),
  /** Each row with its other `cells`, as its kind's `cells` gives them (none when it gives none). */
  items: z.array(deliverableItemRow.extend({ cells: z.array(z.string()) })),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
});

const itemOutput = z.object({
  item: deliverableItemRow,
  group: groupOut.nullable(),
  data: z.record(z.string(), z.unknown()),
  sheet: reviewSheet,
  /** The file the next commit writes for it (path and content); null where the host cannot say. */
  file: z.object({ path: z.string(), content: z.string() }).nullable(),
  canWrite: z.boolean(),
  /**
   * Its change planned for the version asked with `at` (ADR 0003, KO-1306), whose data `data` and `sheet` then hold:
   * `revision` is given back as `baseVersion` with `forVersion` to change it again; null when none is planned there.
   */
  planned: z.object({ version: z.string(), revision: z.number().int().min(1) }).nullable(),
});

/** What `<module>.overview`, `.groups`, `.items` and `.item` give: the window of `@koklo/shell` reads them. */
export type DeliverableOverview = z.output<typeof overviewOutput>;
export type DeliverableGroups = z.output<typeof groupsOutput>;
export type DeliverableItemsPage = z.output<typeof itemsOutput>;
export type DeliverableItemPage = z.output<typeof itemOutput>;

const listInput = z.object({
  projectId: z.uuid(),
  section: SectionId,
  /** `0.2.0` or `v0.2.0`: only the items planned for it; every item when left out. */
  version: VersionAsked.optional(),
});

// ---------------------------------------------------------------------------------------------------------------------
// Pure helpers.

const numbers = (version: string): number[] =>
  version
    .replace(/^v/, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);

/** `0.2.0` after `0.1.0`, `0.10.0` after `0.9.0`. */
export function compareVersionNumbers(a: string, b: string): number {
  const [x, y] = [numbers(a), numbers(b)];
  for (let index = 0; index < 3; index += 1) {
    const diff = (x[index] ?? 0) - (y[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const byKey = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
/** The fields of the review envelope, which a person never writes through `data`. */
const ENVELOPE = new Set([
  "id",
  "group",
  "proposedBy",
  "toReview",
  "reviewed",
  "proposedWhy",
  "addedIn",
]);

interface Stored {
  readonly key: string;
  readonly kind: string;
  readonly section: DeliverableSectionDefinition;
  readonly definition: DeliverableItemDefinition;
  readonly data: ItemData;
  readonly version: number;
  readonly plannedFor: string | null;
}

/** A planned change of an item (ADR 0003), with its kind. */
interface Evolution extends KitSpecEvolution {
  readonly kind: string;
}

interface VersionFacts {
  readonly versions: readonly KitSpecVersion[];
  /** The version asked for, else the current one; null when the project has none. */
  readonly version: KitSpecVersion | null;
}

function normalized(asked: string | undefined): string | undefined {
  return asked === undefined ? undefined : asked.replace(/^v/, "");
}

/**
 * Declares a deliverable (KO-1302): its sections and its item kinds give every operation the three doors serve, with the
 * module's `<module>.read` and `<module>.write`, and its `review`, `versionChanges` and `framing` participations. A module
 * spreads what this returns into `defineModule`.
 */
export function defineDeliverable<const ModuleId extends string>(
  definition: DeliverableDefinition<ModuleId>,
): DeliverableEngine<ModuleId> {
  const { module, deliverable } = definition;
  const read = `${module}.read` as const;
  const write = `${module}.write` as const;
  const groupsKind = definition.groupsKind ?? `${module}.group`;
  const app = definition.app ?? module;
  const itemDefinitions = new Map(definition.items.map((item) => [item.kind, item]));

  // The definition is checked once, when the module loads: a mistake here is the module's, not a person's.
  for (const section of definition.sections) {
    if (!SECTION_ID.test(section.id)) {
      throw new Error(
        `${module}: the section id ${section.id} must be lower case words joined by -.`,
      );
    }
    if ((RESERVED_SECTION_KINDS as readonly string[]).includes(section.kind)) {
      throw new Error(
        `${module}: the section kind ${section.kind} is kept for sprint 15 (Security, Quality) and refused until then.`,
      );
    }
    if (
      section.kind === "list" &&
      (section.item === undefined || !itemDefinitions.has(section.item))
    ) {
      throw new Error(
        `${module}: the list section ${section.id} must name one of the deliverable's items.`,
      );
    }
    if (section.item !== undefined && !itemDefinitions.has(section.item)) {
      throw new Error(
        `${module}: the section ${section.id} names ${section.item}, which is not one of its items.`,
      );
    }
  }
  const summarised = definition.sections.some((section) => section.kind === "summary");
  if (summarised !== (definition.summary !== undefined)) {
    throw new Error(
      summarised
        ? `${module}: a summary section needs the deliverable's summary (its instructions for Koklo).`
        : `${module}: the deliverable's summary needs a summary section to draw it.`,
    );
  }
  const clientRead = `${module}.clientRead` as const;
  const summaryKind = `${module}.summary`;
  const ids = definition.sections.map((section) => section.id);
  const twice = ids.find((id, index) => ids.indexOf(id) !== index);
  if (twice !== undefined) throw new Error(`${module}: the section ${twice} is declared twice.`);
  for (const item of definition.items) {
    if (!item.kind.startsWith(`${module}.`)) {
      throw new Error(`${module}: the item kind ${item.kind} must start with ${module}.`);
    }
  }

  /** The list sections, each with its item: what the operations read and write. */
  const lists = definition.sections.filter(
    (section): section is DeliverableSectionDefinition & { readonly item: string } =>
      section.kind === "list" && section.item !== undefined,
  );
  const listKinds = [...new Set(lists.map((section) => section.item))];

  const sectionOf = (id: string) => {
    const section = lists.find((item) => item.id === id);
    if (!section) {
      throw new NotFound({
        key: "kit.deliverable.error.noSection",
        params: { section: id },
        message: `No list section ${id} in ${module}`,
      });
    }
    return section;
  };
  const itemOf = (section: { readonly item: string }) =>
    itemDefinitions.get(section.item) as DeliverableItemDefinition;

  /** Koklo writes it now: the module says so, else its proposal's latest run. */
  const isWriting = (ctx: OperationContext): Promise<boolean> =>
    definition.writing?.(ctx) ??
    (definition.proposal
      ? deliverableRunWriting(ctx, definition.proposal.runs, ctx.projectId)
      : Promise.resolve(false));
  const titleOf = (item: DeliverableItemDefinition, data: ItemData, key: string) =>
    item.title?.(data) ?? (text(data[item.titleField ?? "title"]) || key);
  const summaryOf = (item: DeliverableItemDefinition, data: ItemData) =>
    item.summary?.(data) ?? (item.summaryField ? text(data[item.summaryField]) : "");
  const sheetOf = (
    item: DeliverableItemDefinition,
    data: ItemData,
    group: string | null = null,
  ): ReviewSheet =>
    reviewSheet.parse({
      rows: (item.sheet?.(data, { group }) ?? []).map((row) => ({
        label: row.label,
        value: row.value,
      })),
      table: item.table?.(data) ?? null,
    });

  /**
   * A value the module gives as one of its message keys (`data.type.timestamp`, `data.value.yes`), said in the reader's
   * language (`date et heure`, `Oui`), KO-1306; any other value as it is (`rendez_vous`, `→ clientes`).
   */
  const say = (ctx: OperationContext, value: string) =>
    value.startsWith(`${module}.`) && MESSAGE_KEY.test(value) ? ctx.t(value) : value;
  /** An item's sheet in the reader's language, as the Review shows it (the window translates its own). */
  const saidSheet = (ctx: OperationContext, sheet: ReviewSheet): ReviewSheet => ({
    rows: sheet.rows.map((row) => ({ label: say(ctx, row.label), value: say(ctx, row.value) })),
    table: sheet.table
      ? {
          ...(sheet.table.title ? { title: say(ctx, sheet.table.title) } : {}),
          columns: sheet.table.columns.map((column) => say(ctx, column)),
          rows: sheet.table.rows.map((cells) => cells.map((cell) => say(ctx, cell))),
        }
      : null,
  });
  /** Where an item's page is in the module's app (`/tables/reservations/rendez_vous`, `-` for no group). */
  const pathOf = (item: {
    readonly key: string;
    readonly section: { readonly id: string };
    readonly data: ItemData;
  }) =>
    `/${item.section.id}/${encodeURIComponent(text(item.data.group) || DELIVERABLE_NO_GROUP)}/${encodeURIComponent(item.key)}`;

  // --- Reading ----------------------------------------------------------------------------------------------------

  async function versionFacts(ctx: OperationContext, asked?: string): Promise<VersionFacts> {
    const versions = await ctx.spec.versions();
    const number = normalized(asked);
    if (number === undefined) {
      return {
        versions,
        version: versions.find((item) => item.current) ?? versions.at(-1) ?? null,
      };
    }
    const version = versions.find((item) => item.number === number);
    if (!version) {
      throw new NotFound({
        key: "kit.deliverable.error.noVersion",
        params: { version: number },
        message: `No version ${number} in this project`,
      });
    }
    return { versions, version };
  }

  /** The version's deliverable is settled: frozen, or the version signed. */
  const isLocked = (version: KitSpecVersion | undefined | null) =>
    Boolean(version && (version.signed || version.deliverables?.[deliverable] === "frozen"));

  async function storedItems(ctx: OperationContext): Promise<Stored[]> {
    const all = await Promise.all(
      listKinds.map(async (kind) => ({ kind, items: await ctx.spec.list(kind) })),
    );
    return all.flatMap(({ kind, items }) => {
      const definitionOf = itemDefinitions.get(kind) as DeliverableItemDefinition;
      // An item belongs to the first list section of its kind.
      const section = lists.find((item) => item.item === kind) as DeliverableSectionDefinition;
      return items.map(
        (item: KitSpecItem): Stored => ({
          key: item.key,
          kind,
          section,
          definition: definitionOf,
          data: item.data,
          version: item.version,
          plannedFor: item.plannedFor ?? null,
        }),
      );
    });
  }

  async function groupsFile(ctx: OperationContext): Promise<{
    sections: Record<string, { id: string; title: string; description: string }[]>;
    version: number | null;
  }> {
    const [element] = await ctx.spec.list(groupsKind);
    if (!element) return { sections: {}, version: null };
    const sections: Record<string, { id: string; title: string; description: string }[]> = {};
    for (const [section, groups] of Object.entries(element.data)) {
      if (!Array.isArray(groups)) continue;
      sections[section] = groups.flatMap((group) => {
        const parsed = groupOut.safeParse({ description: "", ...(group as object) });
        return parsed.success ? [parsed.data] : [];
      });
    }
    return { sections, version: element.version };
  }

  const stateOf = (item: Stored, versions: readonly KitSpecVersion[]) =>
    isLocked(versions.find((version) => version.number === item.plannedFor))
      ? ("frozen" as const)
      : item.data.toReview === true
        ? ("to_review" as const)
        : ("written" as const);

  const rowOf = (item: Stored, versions: readonly KitSpecVersion[]): DeliverableItemRow => ({
    id: item.key,
    section: item.section.id,
    group: text(item.data.group) || null,
    title: titleOf(item.definition, item.data, item.key),
    summary: summaryOf(item.definition, item.data),
    state: stateOf(item, versions),
    plannedFor: item.plannedFor,
    version: item.version,
    reason: text(item.data.proposedWhy) || null,
    reviewed:
      item.data.reviewed === "accepted" || item.data.reviewed === "modified"
        ? item.data.reviewed
        : null,
  });

  const inVersion = (items: readonly Stored[], version: string | undefined) =>
    version === undefined ? items : items.filter((item) => item.plannedFor === version);

  function measuresOf(items: readonly Stored[]): DeliverableMeasure[] {
    const counted = new Map<DeliverableUnit, number>();
    const add = (unit: DeliverableUnit, count: number) =>
      counted.set(unit, (counted.get(unit) ?? 0) + count);
    for (const item of definition.items) {
      const mine = items.filter((stored) => stored.kind === item.kind);
      add(item.unit, mine.length);
      for (const measure of item.measures ?? []) {
        add(
          measure.unit,
          mine.reduce(
            (sum, stored) => sum + Math.max(0, Math.trunc(measure.count(stored.data))),
            0,
          ),
        );
      }
    }
    return [...counted].filter(([, count]) => count > 0).map(([unit, count]) => ({ unit, count }));
  }

  async function findItem(ctx: OperationContext, sectionId: string, key: string): Promise<Stored> {
    const section = sectionOf(sectionId);
    const found = (await storedItems(ctx)).find(
      (item) => item.section.id === section.id && item.key === key,
    );
    if (!found) {
      throw new NotFound({
        key: "kit.deliverable.error.noItem",
        params: { id: key },
        message: `No item ${key} in ${module}/${sectionId}`,
      });
    }
    return found;
  }

  // --- Refusals ---------------------------------------------------------------------------------------------------

  function refuseSettled(versions: readonly KitSpecVersion[], number: string | null): void {
    const version = versions.find((item) => item.number === number);
    if (!version) return;
    const params = { version: version.number };
    if (version.signed) throw new Invalid({ key: "kit.deliverable.error.signed", params });
    const state = version.deliverables?.[deliverable];
    if (state === "frozen") throw new Invalid({ key: "kit.deliverable.error.frozen", params });
    if (state === "dismissed")
      throw new Invalid({ key: "kit.deliverable.error.dismissed", params });
  }

  function refuseBase(item: { readonly version: number }, baseVersion: number): void {
    if (item.version !== baseVersion) {
      throw new Conflict({ key: "kit.error.editedMeanwhile", message: "Edited meanwhile" });
    }
  }

  async function checkedFields(item: DeliverableItemDefinition, data: Record<string, unknown>) {
    const own = Object.fromEntries(Object.entries(data).filter(([key]) => !ENVELOPE.has(key)));
    if (!item.input) return own;
    const parsed = await item.input.safeParseAsync(own);
    if (!parsed.success) {
      throw new Invalid({
        key: "kit.error.invalidInput",
        params: {
          fields: [
            ...new Set(parsed.error.issues.map((issue) => ["data", ...issue.path].join("."))),
          ].join(","),
        },
        message: `Invalid item for ${item.kind}: ${z.prettifyError(parsed.error)}`,
        cause: parsed.error,
      });
    }
    return parsed.data;
  }

  /** The item kind's own check across the items (`check`), before the write. */
  async function checkAgainstOthers(
    ctx: OperationContext,
    item: DeliverableItemDefinition,
    data: ItemData,
    key: string,
  ): Promise<void> {
    if (!item.check) return;
    await item.check(data, {
      key,
      keysOf: async (kind) => (await ctx.spec.list(kind)).map((element) => element.key),
    });
  }

  function checkGroup(
    groups: Record<string, readonly { id: string }[]>,
    section: DeliverableSectionDefinition,
    group: string | null | undefined,
  ): void {
    if (group === undefined || group === null) return;
    if (section.flat || !(groups[section.id] ?? []).some((item) => item.id === group)) {
      throw new NotFound({
        key: "kit.deliverable.error.noGroup",
        params: { group },
        message: `No group ${group} in ${module}/${section.id}`,
      });
    }
  }

  const defaultKey = (data: ItemData, used: readonly string[]) => {
    const given = text(data.id);
    if (given !== "") return given;
    const base = slugOf(data.title ?? data.name, "item")
      .replaceAll("-", "_")
      .slice(0, 60);
    let key = base;
    for (let rank = 2; used.includes(key); rank += 1) key = `${base}_${rank}`;
    return key;
  };

  const logOf = (key: string, params: Record<string, string | number>): MessageRef => ({
    key: `kit.deliverable.log.${key}`,
    params: { deliverable, ...params },
  });

  // --- Operations -------------------------------------------------------------------------------------------------

  const overview = defineOperation({
    id: `${module}.overview`,
    summary: `Gives the ${module} deliverable of one version of a project (the current one unless \`version\` names another): its sections with their counts, what it holds counted, how many of Koklo's proposals are still to review, whether it is frozen or set aside, and whether the person may write it.`,
    permission: read,
    effect: "read",
    input: z.object({ projectId: z.uuid(), version: VersionAsked.optional() }),
    output: overviewOutput,
    async run({ input, ctx }) {
      const [{ version }, items, groups, canWrite] = await Promise.all([
        versionFacts(ctx, input.version),
        storedItems(ctx),
        groupsFile(ctx),
        ctx.can(write),
      ]);
      const mine = inVersion(items, version?.number);
      return {
        version: version?.number ?? null,
        state: version?.deliverables?.[deliverable] ?? ("open" as const),
        frozenAt:
          version?.deliverables?.[deliverable] === "frozen"
            ? (version.deliverablesAt?.[deliverable] ?? null)
            : null,
        signed: version?.signed ?? false,
        sections: definition.sections.map((section) => {
          // A drawing of an item kind (a `diagram`) counts what the list of that kind holds: "6 tables en 4 domaines".
          const counted =
            section.kind === "list"
              ? section
              : (lists.find((list) => list.item === section.item) ?? section);
          const held = mine.filter((item) => item.section.id === counted.id);
          const unit = section.item ? (itemDefinitions.get(section.item)?.unit ?? null) : null;
          return {
            id: section.id,
            kind: section.kind as DeliverableSectionKind,
            flat: section.kind === "list" && section.flat === true,
            unit: section.kind === "list" ? unit : null,
            items: held.length,
            groups: counted.flat ? 0 : (groups.sections[counted.id] ?? []).length,
            toReview:
              section.kind === "list"
                ? held.filter((item) => item.data.toReview === true).length
                : 0,
          };
        }),
        measures: measuresOf(mine),
        items: mine.length,
        toReview: mine.filter((item) => item.data.toReview === true).length,
        canWrite:
          canWrite && !isLocked(version) && version?.deliverables?.[deliverable] !== "dismissed",
        proposable: definition.proposal !== undefined,
      };
    },
  });

  const groupsOperation = defineOperation({
    id: `${module}.groups`,
    summary: `Gives the groups of one section of the ${module} deliverable, in their order, each with how many items it holds (for one \`version\`, or every item), and how many items are in no group.`,
    permission: read,
    effect: "read",
    input: listInput,
    output: groupsOutput,
    async run({ input, ctx }) {
      const section = sectionOf(input.section);
      const version = normalized(input.version);
      if (version !== undefined) await versionFacts(ctx, version);
      const [items, groups] = await Promise.all([storedItems(ctx), groupsFile(ctx)]);
      const held = inVersion(items, version).filter((item) => item.section.id === section.id);
      const list = section.flat ? [] : (groups.sections[section.id] ?? []);
      const count = (group: string) => held.filter((item) => item.data.group === group).length;
      return {
        section: section.id,
        groups: list.map((group) => ({ ...group, count: count(group.id) })),
        ungrouped: held.filter((item) => !list.some((group) => group.id === item.data.group))
          .length,
        total: held.length,
      };
    },
  });

  const itemsOperation = defineOperation({
    id: `${module}.items`,
    summary: `Lists the items of one section of the ${module} deliverable, ${DELIVERABLE_PAGE_SIZE} a \`page\`: those of one \`group\` (\`none\` for those in no group), or those whose id, title or text hold the words of \`query\`, for one \`version\` or every item.`,
    permission: read,
    effect: "read",
    input: listInput.extend({
      group: z.union([GroupId, z.literal("none")]).optional(),
      query: z.string().trim().max(200).optional(),
      page: z.number().int().min(1).optional(),
    }),
    output: itemsOutput,
    async run({ input, ctx }) {
      const section = sectionOf(input.section);
      const version = normalized(input.version);
      const [{ versions }, items, groups] = await Promise.all([
        versionFacts(ctx, version),
        storedItems(ctx),
        groupsFile(ctx),
      ]);
      const list = section.flat ? [] : (groups.sections[section.id] ?? []);
      const group =
        input.group === undefined || input.group === "none"
          ? null
          : (list.find((item) => item.id === input.group) ?? null);
      if (input.group !== undefined && input.group !== "none" && group === null) {
        checkGroup(groups.sections, section, input.group);
      }
      const words = (input.query ?? "").toLocaleLowerCase().split(/\s+/).filter(Boolean);
      const held = inVersion(items, version)
        .filter((item) => item.section.id === section.id)
        .filter((item) =>
          input.group === undefined
            ? true
            : input.group === "none"
              ? !list.some((known) => known.id === item.data.group)
              : item.data.group === input.group,
        )
        .filter((item) => {
          if (words.length === 0) return true;
          const haystack = `${item.key} ${JSON.stringify(item.data)}`.toLocaleLowerCase();
          return words.every((word) => haystack.includes(word));
        })
        .map((item) => ({
          ...rowOf(item, versions),
          cells: (item.definition.cells?.(item.data) ?? []).map(String),
        }))
        .sort((a, b) => byKey(a.id, b.id));
      const last = Math.max(1, Math.ceil(held.length / DELIVERABLE_PAGE_SIZE));
      const page = Math.min(input.page ?? 1, last);
      return {
        section: section.id,
        group,
        items: held.slice((page - 1) * DELIVERABLE_PAGE_SIZE, page * DELIVERABLE_PAGE_SIZE),
        total: held.length,
        page,
        pageSize: DELIVERABLE_PAGE_SIZE,
      };
    },
  });

  const itemOperation = defineOperation({
    id: `${module}.item`,
    summary: `Gives one item of the ${module} deliverable whole: its row (group, state, planned version, Koklo's reason), its data, its sheet (rows and table) and the exact file the spec repository holds for it (the YAML view).`,
    permission: read,
    effect: "read",
    input: z.object({
      projectId: z.uuid(),
      section: SectionId,
      id: ItemKey,
      /** `0.2.0`: the item as its change planned for that version holds it (ADR 0003), when one is planned there. */
      at: VersionChoice.optional(),
    }),
    output: itemOutput,
    async run({ input, ctx }) {
      const [item, { versions }, groups, canWrite] = await Promise.all([
        findItem(ctx, input.section, input.id),
        versionFacts(ctx),
        groupsFile(ctx),
        ctx.can(write),
      ]);
      const planned =
        input.at === undefined
          ? undefined
          : (await ctx.spec.evolutions(item.kind)).find(
              (evolution) => evolution.key === item.key && evolution.version === input.at,
            );
      const data = planned?.data ?? item.data;
      const row = rowOf({ ...item, data }, versions);
      const file = await ctx.spec.file(item.kind, item.key).catch(() => null);
      const group =
        (groups.sections[item.section.id] ?? []).find((known) => known.id === row.group) ?? null;
      return {
        item: row,
        group,
        data: { ...data },
        sheet: sheetOf(item.definition, data, group?.title ?? null),
        file,
        canWrite: canWrite && row.state !== "frozen",
        planned: planned ? { version: planned.version, revision: planned.revision } : null,
      };
    },
  });

  const createItem = defineOperation({
    id: `${module}.createItem`,
    summary: `Adds an item to one section of the ${module} deliverable (in a \`group\` of it, or none): \`data\` holds its own fields, \`id\` its key (made from its title when left out). Without \`plannedFor\` it takes the version the person's desktop follows, else the current one. Refused in a version that is signed, or where the deliverable is frozen or set aside.`,
    permission: write,
    effect: "write",
    input: z.object({
      projectId: z.uuid(),
      section: SectionId,
      group: GroupId.optional(),
      id: ItemKey.optional(),
      data: ItemFields,
      plannedFor: VersionChoice.nullable().optional(),
    }),
    output: z.object({ item: deliverableItemRow }),
    async run({ input, ctx }) {
      await ctx.spec.lock();
      const section = sectionOf(input.section);
      const item = itemOf(section);
      const [versions, groups, used] = await Promise.all([
        ctx.spec.versions(),
        groupsFile(ctx),
        ctx.spec.keys(item.kind),
      ]);
      checkGroup(groups.sections, section, input.group);
      const fields = await checkedFields(item, input.data);
      const current = versions.find((version) => version.current)?.number;
      const followed = versions.find((version) => version.followed && !version.signed)?.number;
      const target =
        input.plannedFor === undefined ? (followed ?? current ?? null) : input.plannedFor;
      refuseSettled(versions, target);
      const named = input.id === undefined ? fields : { ...fields, id: input.id };
      const key = (item.keyOf ?? defaultKey)(named, used);
      if (used.includes(key) && input.id !== undefined) {
        throw new Conflict({ key: "kit.error.alreadyExists", message: `${key} exists` });
      }
      await checkAgainstOthers(ctx, item, fields, key);
      const data = {
        ...fields,
        id: key,
        ...(input.group === undefined ? {} : { group: input.group }),
        ...(current === undefined ? {} : { addedIn: current }),
      };
      const written = await ctx.spec.write({
        op: "create",
        kind: item.kind,
        data,
        ...(target === null ? { plannedFor: null } : { plannedFor: target }),
      });
      return {
        item: rowOf(
          {
            key: written.key,
            kind: item.kind,
            section,
            definition: item,
            data,
            version: written.version,
            plannedFor: target,
          },
          versions,
        ),
      };
    },
    log: ({ output }) => logOf("itemCreated", { title: output.item.title }),
  });

  /**
   * A change of an item planned for a later version (ADR 0003, KO-1306): its evolution for `forVersion` is written, the
   * item stays as its own version holds it. `baseVersion` is the evolution's revision, 0 when none is planned yet.
   */
  async function planForLater(
    ctx: OperationContext,
    item: Stored,
    versions: readonly KitSpecVersion[],
    input: { readonly forVersion: string; readonly baseVersion: number; readonly data: ItemData },
  ) {
    const later = input.forVersion;
    if (
      item.plannedFor === null ||
      compareVersionNumbers(later, item.plannedFor) <= 0 ||
      !versions.some((version) => version.number === later)
    ) {
      throw new Invalid({
        key: "kit.deliverable.error.laterVersion",
        params: { version: item.plannedFor ?? later },
        message: `A change of ${item.key} is planned for an unsigned version above its own`,
      });
    }
    refuseSettled(versions, later);
    const planned = (await ctx.spec.evolutions(item.kind)).find(
      (evolution) => evolution.key === item.key && evolution.version === later,
    );
    refuseBase({ version: planned?.revision ?? 0 }, input.baseVersion);
    const base = planned?.data ?? item.data;
    const fields = await checkedFields(item.definition, {
      ...stripEnvelope(base),
      ...input.data,
    });
    await checkAgainstOthers(ctx, item.definition, fields, item.key);
    const data = { ...envelopeOf(base), ...fields, id: item.key };
    const written = await ctx.spec.write({
      op: "update",
      kind: item.kind,
      key: item.key,
      baseVersion: input.baseVersion,
      data,
      evolution: later,
    });
    return {
      item: rowOf({ ...item, data }, versions),
      planned: { version: later, revision: written.version },
    };
  }

  const updateItem = defineOperation({
    id: `${module}.updateItem`,
    summary: `Changes an item of the ${module} deliverable: \`data\` holds the fields to change (the others stay), \`baseVersion\` the item's version you read. Refused in a version that is signed, or where the deliverable is frozen or set aside. With \`forVersion\` (such as 0.2.0, an unsigned version above the item's where the deliverable is open), the change is planned for that version without touching the item in its own version (ADR 0003): \`baseVersion\` is then that change's revision (0 when none is planned yet, as \`${module}.item\` with \`at\` gives it). An item of a frozen or signed version only changes this way.`,
    permission: write,
    effect: "write",
    input: z.object({
      projectId: z.uuid(),
      section: SectionId,
      id: ItemKey,
      /** The item's version; with `forVersion`, its planned change's revision (0 when none yet). */
      baseVersion: z.number().int().min(0),
      data: ItemFields,
      forVersion: VersionChoice.optional(),
    }),
    output: z.object({
      item: deliverableItemRow,
      /** The change planned with `forVersion`: its version and its new revision; left out otherwise. */
      planned: z.object({ version: z.string(), revision: z.number().int().min(1) }).optional(),
    }),
    async run({ input, ctx }) {
      await ctx.spec.lock();
      const [item, versions] = await Promise.all([
        findItem(ctx, input.section, input.id),
        ctx.spec.versions(),
      ]);
      if (input.forVersion !== undefined && input.forVersion !== item.plannedFor) {
        return planForLater(ctx, item, versions, { ...input, forVersion: input.forVersion });
      }
      refuseBase(item, input.baseVersion);
      refuseSettled(versions, item.plannedFor);
      const fields = await checkedFields(item.definition, {
        ...stripEnvelope(item.data),
        ...input.data,
      });
      await checkAgainstOthers(ctx, item.definition, fields, item.key);
      const data = { ...envelopeOf(item.data), ...fields, id: item.key };
      const written = await ctx.spec.write({
        op: "update",
        kind: item.kind,
        key: item.key,
        baseVersion: input.baseVersion,
        data,
      });
      return { item: rowOf({ ...item, data, version: written.version }, versions) };
    },
    log: ({ output }) => logOf("itemUpdated", { title: output.item.title }),
  });

  const moveItem = defineOperation({
    id: `${module}.moveItem`,
    summary: `Moves an item of the ${module} deliverable to another \`group\` of its section (null: none) and/or plans it for another version (\`plannedFor\`, null: later). Refused from or into a version that is signed, or where the deliverable is frozen or set aside.`,
    permission: write,
    effect: "write",
    input: z.object({
      projectId: z.uuid(),
      section: SectionId,
      id: ItemKey,
      baseVersion: BaseVersion,
      group: GroupId.nullable().optional(),
      plannedFor: VersionChoice.nullable().optional(),
    }),
    output: z.object({ item: deliverableItemRow }),
    async run({ input, ctx }) {
      await ctx.spec.lock();
      const [item, versions, groups] = await Promise.all([
        findItem(ctx, input.section, input.id),
        ctx.spec.versions(),
        groupsFile(ctx),
      ]);
      refuseBase(item, input.baseVersion);
      refuseSettled(versions, item.plannedFor);
      if (input.plannedFor !== undefined) refuseSettled(versions, input.plannedFor);
      checkGroup(groups.sections, item.section, input.group);
      const { group: _, ...rest } = item.data;
      const data =
        input.group === undefined
          ? { ...item.data }
          : { ...rest, ...(input.group === null ? {} : { group: input.group }) };
      const plannedFor = input.plannedFor === undefined ? item.plannedFor : input.plannedFor;
      const written = await ctx.spec.write({
        op: "update",
        kind: item.kind,
        key: item.key,
        baseVersion: input.baseVersion,
        data,
        ...(input.plannedFor === undefined ? {} : { plannedFor: input.plannedFor }),
      });
      return { item: rowOf({ ...item, data, plannedFor, version: written.version }, versions) };
    },
    log: ({ output }) => logOf("itemMoved", { title: output.item.title }),
  });

  const deleteItem = defineOperation({
    id: `${module}.deleteItem`,
    summary: `Deletes an item of the ${module} deliverable for good (\`baseVersion\`: the item's version you read). Refused in a version that is signed, or where the deliverable is frozen or set aside.`,
    permission: write,
    effect: "write",
    input: z.object({
      projectId: z.uuid(),
      section: SectionId,
      id: ItemKey,
      baseVersion: BaseVersion,
    }),
    output: z.object({ id: z.string(), title: z.string() }),
    async run({ input, ctx }) {
      await ctx.spec.lock();
      const [item, versions] = await Promise.all([
        findItem(ctx, input.section, input.id),
        ctx.spec.versions(),
      ]);
      refuseBase(item, input.baseVersion);
      refuseSettled(versions, item.plannedFor);
      await ctx.spec.write({
        op: "delete",
        kind: item.kind,
        key: item.key,
        baseVersion: item.version,
      });
      return { id: item.key, title: titleOf(item.definition, item.data, item.key) };
    },
    log: ({ output }) => logOf("itemDeleted", { title: output.title }),
  });

  /** Writes the groups file with one section's groups changed, creating the file for the first group. */
  async function writeGroups(
    ctx: OperationContext,
    file: Awaited<ReturnType<typeof groupsFile>>,
    section: string,
    groups: readonly { id: string; title: string; description: string }[],
  ): Promise<void> {
    const data = { ...file.sections, [section]: groups };
    if (groups.length === 0) delete data[section];
    if (file.version === null) {
      await ctx.spec.write({ op: "create", kind: groupsKind, data });
    } else {
      await ctx.spec.write({
        op: "update",
        kind: groupsKind,
        key: "groups",
        baseVersion: file.version,
        data,
      });
    }
  }

  function groupedSection(id: string) {
    const section = sectionOf(id);
    if (section.flat) {
      throw new Invalid({
        key: "kit.deliverable.error.flatSection",
        params: { section: id },
        message: `The section ${id} of ${module} has no groups`,
      });
    }
    return section;
  }

  const createGroup = defineOperation({
    id: `${module}.createGroup`,
    summary: `Adds a group at the end of one section of the ${module} deliverable: its \`title\`, a \`description\`, and its \`id\` (made from its title when left out).`,
    permission: write,
    effect: "write",
    input: z.object({
      projectId: z.uuid(),
      section: SectionId,
      title: Title,
      description: Description.default(""),
      id: GroupId.optional(),
    }),
    output: z.object({ group: groupOut }),
    async run({ input, ctx }) {
      await ctx.spec.lock();
      const section = groupedSection(input.section);
      const file = await groupsFile(ctx);
      const list = file.sections[section.id] ?? [];
      const used = list.map((group) => group.id);
      if (input.id !== undefined && used.includes(input.id)) {
        throw new Conflict({ key: "kit.error.alreadyExists", message: `${input.id} exists` });
      }
      const base = input.id ?? slugOf(input.title, "group").slice(0, 70);
      let id = base;
      for (let rank = 2; used.includes(id); rank += 1) id = `${base}-${rank}`;
      const group = { id, title: input.title, description: input.description };
      await writeGroups(ctx, file, section.id, [...list, group]);
      return { group };
    },
    log: ({ output }) => logOf("groupCreated", { title: output.group.title }),
  });

  const updateGroup = defineOperation({
    id: `${module}.updateGroup`,
    summary: `Renames a group of one section of the ${module} deliverable, changes its description, or moves it to another \`position\` (1 is the first).`,
    permission: write,
    effect: "write",
    input: z.object({
      projectId: z.uuid(),
      section: SectionId,
      group: GroupId,
      title: Title.optional(),
      description: Description.optional(),
      position: z.number().int().min(1).optional(),
    }),
    output: z.object({ group: groupOut }),
    async run({ input, ctx }) {
      await ctx.spec.lock();
      const section = groupedSection(input.section);
      const file = await groupsFile(ctx);
      checkGroup(file.sections, section, input.group);
      const list = [...(file.sections[section.id] ?? [])];
      const at = list.findIndex((group) => group.id === input.group);
      const current = list[at] as { id: string; title: string; description: string };
      const group = {
        id: current.id,
        title: input.title ?? current.title,
        description: input.description ?? current.description,
      };
      list.splice(at, 1);
      list.splice(Math.min((input.position ?? at + 1) - 1, list.length), 0, group);
      await writeGroups(ctx, file, section.id, list);
      return { group };
    },
    log: ({ output }) => logOf("groupUpdated", { title: output.group.title }),
  });

  const deleteGroup = defineOperation({
    id: `${module}.deleteGroup`,
    summary: `Deletes an empty group of one section of the ${module} deliverable; refused while it holds an item.`,
    permission: write,
    effect: "write",
    input: z.object({ projectId: z.uuid(), section: SectionId, group: GroupId }),
    output: z.object({ group: groupOut }),
    async run({ input, ctx }) {
      await ctx.spec.lock();
      const section = groupedSection(input.section);
      const [file, items] = await Promise.all([groupsFile(ctx), storedItems(ctx)]);
      checkGroup(file.sections, section, input.group);
      const held = items.filter(
        (item) => item.section.id === section.id && item.data.group === input.group,
      ).length;
      if (held > 0) {
        throw new Invalid({
          key: "kit.deliverable.error.groupNotEmpty",
          params: { count: held },
          message: `The group ${input.group} still holds ${held} items`,
        });
      }
      const list = file.sections[section.id] ?? [];
      const group = list.find((item) => item.id === input.group) as z.output<typeof groupOut>;
      await writeGroups(
        ctx,
        file,
        section.id,
        list.filter((item) => item.id !== input.group),
      );
      return { group };
    },
    log: ({ output }) => logOf("groupDeleted", { title: output.group.title }),
  });

  // --- The Review -------------------------------------------------------------------------------------------------

  /** A proposal's id in the Review: `<section>.<key>` (`tables.rendez_vous`), unique across the deliverable's kinds. */
  const proposalId = (item: Stored) => `${item.section.id}.${item.key}`;
  /** A Review group: a section's group (`tables/reservations`), or a flat section (`tables`). */
  const reviewGroupId = (item: Stored) =>
    item.section.flat || !text(item.data.group)
      ? item.section.id
      : `${item.section.id}/${text(item.data.group)}`;

  const proposalsOf = (items: readonly Stored[], version: string | undefined) =>
    inVersion(items, version).filter((item) => item.data.proposedBy === "koklo");

  const reviewStateOf = (item: Stored) =>
    item.data.toReview === true
      ? ("to_review" as const)
      : item.data.reviewed === "modified"
        ? ("modified" as const)
        : ("accepted" as const);

  async function reviewGroupsOf(ctx: OperationContext, proposals: readonly Stored[]) {
    const file = await groupsFile(ctx);
    const order: { id: string; title: string; description: string }[] = [];
    for (const section of lists) {
      const mine = proposals.filter((item) => item.section.id === section.id);
      if (mine.length === 0) continue;
      for (const group of section.flat ? [] : (file.sections[section.id] ?? [])) {
        order.push({ ...group, id: `${section.id}/${group.id}` });
      }
      order.push({ id: section.id, title: ctx.t(section.title), description: "" });
    }
    return order.filter((group) => proposals.some((item) => reviewGroupId(item) === group.id));
  }

  const counts = (items: readonly Stored[]) => ({
    toReview: items.filter((item) => item.data.toReview === true).length,
    reviewed: items.filter((item) => item.data.toReview !== true).length,
    total: items.length,
  });

  const reviewSummary = defineReviewSummary({
    module,
    permission: read,
    async run({ input, ctx }) {
      const [{ version }, items] = await Promise.all([
        versionFacts(ctx, input.version),
        storedItems(ctx),
      ]);
      return {
        version: version?.number ?? null,
        ...counts(proposalsOf(items, version?.number)),
        proposedAt: null,
      };
    },
  });

  const reviewGroups = defineReviewGroups({
    module,
    permission: read,
    async run({ input, ctx }) {
      const [{ version }, items, canWrite] = await Promise.all([
        versionFacts(ctx, input.version),
        storedItems(ctx),
        ctx.can(write),
      ]);
      const proposals = proposalsOf(items, version?.number);
      const groups = await reviewGroupsOf(ctx, proposals);
      const words = (input.query ?? "").toLocaleLowerCase().split(/\s+/).filter(Boolean);
      const asked =
        input.group !== undefined
          ? proposals.filter((item) => reviewGroupId(item) === input.group)
          : words.length > 0
            ? proposals.filter((item) => {
                const haystack =
                  `${item.key} ${titleOf(item.definition, item.data, item.key)} ${summaryOf(item.definition, item.data)}`.toLocaleLowerCase();
                return words.every((word) => haystack.includes(word));
              })
            : [];
      const sorted = [...asked].sort((a, b) => byKey(proposalId(a), proposalId(b)));
      const last = Math.max(1, Math.ceil(sorted.length / REVIEW_PAGE_SIZE));
      const page = Math.min(input.page ?? 1, last);
      return {
        version: version?.number ?? null,
        proposedAt: null,
        ...counts(proposals),
        accepted: proposals.filter(
          (item) => item.data.toReview !== true && item.data.reviewed !== "modified",
        ).length,
        modified: proposals.filter((item) => item.data.reviewed === "modified").length,
        canAccept: canWrite && !isLocked(version),
        groups: groups.map((group) => ({
          ...group,
          ...counts(proposals.filter((item) => reviewGroupId(item) === group.id)),
        })),
        items: sorted.slice((page - 1) * REVIEW_PAGE_SIZE, page * REVIEW_PAGE_SIZE).map((item) => ({
          id: proposalId(item),
          group: reviewGroupId(item),
          title: titleOf(item.definition, item.data, item.key),
          summary: summaryOf(item.definition, item.data),
          kind: "new" as const,
          state: reviewStateOf(item),
          reason: text(item.data.proposedWhy) || null,
        })),
        itemTotal: sorted.length,
        page,
      };
    },
  });

  /** What a person keeps of Koklo's proposal: the envelope says it was reviewed, and how. */
  const reviewedData = (data: ItemData, how: "accepted" | "modified") => {
    const { toReview: _, ...rest } = data;
    return { ...rest, reviewed: how };
  };

  const acceptGroup = defineReviewAcceptGroup({
    module,
    permission: write,
    async run({ input, ctx }) {
      await ctx.spec.lock();
      const [{ version }, items] = await Promise.all([
        versionFacts(ctx, input.version),
        storedItems(ctx),
      ]);
      const proposals = proposalsOf(items, version?.number);
      const group = (await reviewGroupsOf(ctx, proposals)).find((item) => item.id === input.group);
      if (!group) {
        throw new NotFound({
          key: "kit.deliverable.error.noGroup",
          params: { group: input.group },
          message: `No group ${input.group} of proposals in ${module}`,
        });
      }
      const waiting = proposals.filter(
        (item) => reviewGroupId(item) === input.group && item.data.toReview === true,
      );
      if (waiting.length > 0) refuseSettled(await ctx.spec.versions(), version?.number ?? null);
      for (const item of waiting) {
        await ctx.spec.write({
          op: "update",
          kind: item.kind,
          key: item.key,
          baseVersion: item.version,
          data: reviewedData(item.data, "accepted"),
        });
      }
      return { group: group.title, accepted: waiting.length };
    },
    log: ({ output }) =>
      output.accepted === 0
        ? null
        : logOf("groupAccepted", { group: output.group, count: output.accepted }),
  });

  async function proposalOf(ctx: OperationContext, id: string): Promise<Stored> {
    const dot = id.indexOf(".");
    const section = lists.find((item) => item.id === id.slice(0, dot));
    const key = id.slice(dot + 1);
    const found =
      dot > 0 && section
        ? (await storedItems(ctx)).find(
            (item) =>
              item.section.id === section.id &&
              item.key === key &&
              item.data.proposedBy === "koklo",
          )
        : undefined;
    if (!found) {
      throw new NotFound({
        key: "kit.deliverable.error.noItem",
        params: { id },
        message: `No proposal ${id} in ${module}`,
      });
    }
    return found;
  }

  const reviewProposal = defineReviewProposal({
    module,
    permission: read,
    async run({ input, ctx }) {
      const [{ versions, version }, item, items, canWrite] = await Promise.all([
        versionFacts(ctx, input.version),
        proposalOf(ctx, input.proposal),
        storedItems(ctx),
        ctx.can(write),
      ]);
      const proposals = proposalsOf(items, version?.number);
      const groupId = reviewGroupId(item);
      const group = (await reviewGroupsOf(ctx, [item]))[0] ?? { id: groupId, title: groupId };
      return {
        version: version?.number ?? null,
        canWrite: canWrite && !isLocked(versions.find((row) => row.number === item.plannedFor)),
        proposal: {
          id: proposalId(item),
          title: titleOf(item.definition, item.data, item.key),
          summary: summaryOf(item.definition, item.data),
          sheet: saidSheet(
            ctx,
            sheetOf(item.definition, item.data, text(item.data.group) ? group.title : null),
          ),
          open: { app, path: pathOf(item) },
          plannedFor: item.plannedFor,
          kind: "new" as const,
          state: reviewStateOf(item),
          reason: text(item.data.proposedWhy) || null,
          baseVersion: item.version,
        },
        group: { id: group.id, title: group.title },
        siblings: proposals
          .filter((sibling) => reviewGroupId(sibling) === groupId)
          .sort((a, b) => byKey(proposalId(a), proposalId(b)))
          .map((sibling) => ({ id: proposalId(sibling), state: reviewStateOf(sibling) })),
        versions: versions
          .filter((row) => !isLocked(row) && row.deliverables?.[deliverable] !== "dismissed")
          .map((row) => ({ number: row.number, current: row.current })),
      };
    },
  });

  const acceptProposed = defineReviewAcceptProposal({
    module,
    permission: write,
    async run({ input, ctx }) {
      await ctx.spec.lock();
      const [item, versions] = await Promise.all([
        proposalOf(ctx, input.proposal),
        ctx.spec.versions(),
      ]);
      refuseBase(item, input.baseVersion);
      refuseSettled(versions, item.plannedFor);
      if (input.plannedFor !== undefined) refuseSettled(versions, input.plannedFor);
      const changes: Record<string, unknown> = {};
      const titleField = item.definition.titleField ?? "title";
      if (input.title !== undefined && input.title !== text(item.data[titleField])) {
        changes[titleField] = input.title;
      }
      const summaryField = item.definition.summaryField;
      if (
        summaryField &&
        input.summary !== undefined &&
        input.summary !== text(item.data[summaryField])
      ) {
        changes[summaryField] = input.summary;
      }
      const how = Object.keys(changes).length > 0 ? "modified" : "accepted";
      const data = reviewedData({ ...item.data, ...changes }, how);
      const plannedFor = input.plannedFor === undefined ? item.plannedFor : input.plannedFor;
      const written = await ctx.spec.write({
        op: "update",
        kind: item.kind,
        key: item.key,
        baseVersion: item.version,
        data,
        ...(input.plannedFor === undefined ? {} : { plannedFor: input.plannedFor }),
      });
      return {
        id: proposalId(item),
        title: titleOf(item.definition, data, item.key),
        plannedFor,
        reviewed: how,
        version: written.version,
      };
    },
    log: ({ output }) => logOf("proposalAccepted", { title: output.title }),
  });

  const dismissProposed = defineReviewDismissProposal({
    module,
    permission: write,
    async run({ input, ctx }) {
      await ctx.spec.lock();
      const [item, versions] = await Promise.all([
        proposalOf(ctx, input.proposal),
        ctx.spec.versions(),
      ]);
      refuseBase(item, input.baseVersion);
      refuseSettled(versions, item.plannedFor);
      const group = (await reviewGroupsOf(ctx, [item]))[0];
      await ctx.spec.write({
        op: "delete",
        kind: item.kind,
        key: item.key,
        baseVersion: item.version,
      });
      return {
        id: proposalId(item),
        title: titleOf(item.definition, item.data, item.key),
        group: group?.title ?? item.section.id,
      };
    },
    log: ({ output }) => logOf("proposalDismissed", { title: output.title }),
  });

  // --- The Versions' part: what changes from one version to another ----------------------------------------------

  /** The items as a version holds them: a signed one as the client signed it, another one up to its number. */
  async function itemsAt(
    ctx: OperationContext,
    versions: readonly KitSpecVersion[],
    number: string,
    items: readonly Stored[],
    evolutions: readonly Evolution[],
  ): Promise<Map<string, Stored>> {
    const version = versions.find((row) => row.number === number);
    const held = new Map<string, Stored>();
    if (version?.signed) {
      for (const kind of listKinds) {
        const snapshot = await ctx.spec.snapshot(kind, number);
        const section = lists.find((item) => item.item === kind) as DeliverableSectionDefinition;
        const definitionOf = itemDefinitions.get(kind) as DeliverableItemDefinition;
        for (const entry of snapshot) {
          held.set(`${section.id}.${entry.key}`, {
            key: entry.key,
            kind,
            section,
            definition: definitionOf,
            data: entry.data,
            version: 1,
            plannedFor: number,
          });
        }
      }
      if (held.size > 0) return held;
    }
    for (const item of items) {
      if (item.plannedFor !== null && compareVersionNumbers(item.plannedFor, number) <= 0) {
        // Its change planned up to this version (KO-1306, ADR 0003): the latest one is what the version holds.
        const change = evolutions
          .filter(
            (evolution) =>
              evolution.kind === item.kind &&
              evolution.key === item.key &&
              compareVersionNumbers(evolution.version, number) <= 0,
          )
          .sort((a, b) => compareVersionNumbers(a.version, b.version))
          .at(-1);
        held.set(proposalId(item), change ? { ...item, data: change.data } : item);
      }
    }
    return held;
  }

  /** The planned changes of every item kind (ADR 0003), with their kind. */
  async function evolutionsOf(ctx: OperationContext): Promise<Evolution[]> {
    const all = await Promise.all(
      listKinds.map(async (kind) =>
        (await ctx.spec.evolutions(kind)).map((evolution) => ({ ...evolution, kind })),
      ),
    );
    return all.flat();
  }

  /**
   * An item's lines, as the Versions page compares them, in the reader's language (KO-1306): each sheet row
   * (`Rôle : Un rendez-vous pris par une cliente`), then each row of its table, its cells joined
   * (`statut · texte · Oui`). A line is known by its label's key (`data.sheet.role`) or its first cell.
   */
  const linesOf = (
    ctx: OperationContext,
    item: Stored,
    group: string | null,
  ): { id: string; text: string }[] => {
    const raw = sheetOf(item.definition, item.data, group);
    const sheet = saidSheet(ctx, raw);
    return [
      ...sheet.rows.map((row, index) => ({
        id: raw.rows[index]?.label ?? row.label,
        text: ctx.t("kit.deliverable.line", { label: row.label, value: row.value }),
      })),
      ...(sheet.table?.rows ?? []).map((cells, index) => ({
        id: cells[0] ?? String(index + 1),
        text: cells.filter((cell) => cell.trim() !== "").join(" · "),
      })),
    ];
  };

  const marked = (
    lines: readonly { id: string; text: string }[],
    other: readonly { id: string; text: string }[],
    mark: "removed" | "added",
  ): VersionDiffLine[] =>
    lines.map((line) => ({
      ...line,
      mark: other.some((item) => item.id === line.id && item.text === line.text) ? "same" : mark,
    }));

  const diff = defineOperation({
    id: `${module}.diff`,
    summary: `Gives the ${module} deliverable's part of what changes from one version of a project to another: each item new, modified or retired, with its lines before and after.`,
    permission: read,
    effect: "read",
    input: versionDiffInput,
    output: versionDiffOutput,
    async run({ input, ctx }) {
      const from = input.from.replace(/^v/, "");
      const to = input.to.replace(/^v/, "");
      const [versions, items, file, evolutions] = await Promise.all([
        ctx.spec.versions(),
        storedItems(ctx),
        groupsFile(ctx),
        evolutionsOf(ctx),
      ]);
      const [before, after] = await Promise.all([
        itemsAt(ctx, versions, from, items, evolutions),
        itemsAt(ctx, versions, to, items, evolutions),
      ]);
      const partOf = (item: Stored) => {
        const group = (file.sections[item.section.id] ?? []).find(
          (known) => known.id === item.data.group,
        );
        return group
          ? { id: group.id, title: group.title }
          : { id: item.section.id, title: ctx.t(item.section.title) };
      };
      const groupTitleOf = (item: Stored) =>
        (file.sections[item.section.id] ?? []).find((known) => known.id === item.data.group)
          ?.title ?? null;
      const changes: VersionDiffChange[] = [];
      /** Each change's section, by its rank among the deliverable's sections: the diff is ordered by section first. */
      const sectionRank: number[] = [];
      for (const id of new Set([...before.keys(), ...after.keys()])) {
        const old = before.get(id);
        const now = after.get(id);
        const shown = (now ?? old) as Stored;
        const oldLines = old ? linesOf(ctx, old, groupTitleOf(old)) : [];
        const newLines = now ? linesOf(ctx, now, groupTitleOf(now)) : [];
        const change = !old ? "new" : !now ? "retired" : null;
        const { group: _a, reviewed: _b, toReview: _c, ...oldRest } = old?.data ?? {};
        const { group: _d, reviewed: _e, toReview: _f, ...newRest } = now?.data ?? {};
        const fields: VersionDiffChange["what"]["fields"] = [];
        if (old && now) {
          if (
            titleOf(old.definition, old.data, old.key) !==
            titleOf(now.definition, now.data, now.key)
          ) {
            fields.push("title");
          }
          if (text(old.data.group) !== text(now.data.group)) fields.push("part");
          if (JSON.stringify(oldRest) !== JSON.stringify(newRest)) fields.push("content");
        }
        if (change === null && fields.length === 0) continue;
        const changedLines =
          change === null
            ? marked(newLines, oldLines, "added").filter((line) => line.mark !== "same").length +
              marked(oldLines, newLines, "removed").filter((line) => line.mark !== "same").length
            : (now ? newLines : oldLines).length;
        sectionRank.push(lists.findIndex((section) => section.id === shown.section.id));
        changes.push({
          id: shown.key,
          title: titleOf(shown.definition, shown.data, shown.key),
          part: partOf(shown),
          change: change ?? "modified",
          what: {
            unit: "line",
            changed: changedLines,
            of: (now ? newLines : oldLines).length,
            fields,
          },
          before: old ? marked(oldLines, newLines, "removed") : null,
          after: now ? marked(newLines, oldLines, "added") : null,
          requested: null,
          open: { app, path: pathOf(shown) },
        });
      }
      const rank = new Map(changes.map((change, index) => [change, sectionRank[index] ?? 0]));
      changes.sort(
        (a, b) =>
          (rank.get(a) ?? 0) - (rank.get(b) ?? 0) ||
          a.part.title.localeCompare(b.part.title) ||
          byKey(a.id, b.id),
      );
      return { from, to, changes };
    },
  });

  /**
   * What a version holds of the deliverable (the current one for null; every item in a project without versions), its
   * sheets in the reader's language: what Koklo summarises and the client's read-only document (KO-1307).
   */
  async function contentAt(
    ctx: OperationContext,
    number: string | null,
  ): Promise<DeliverableContent> {
    const [{ versions, version }, items, file, evolutions] = await Promise.all([
      versionFacts(ctx, number ?? undefined),
      storedItems(ctx),
      groupsFile(ctx),
      evolutionsOf(ctx),
    ]);
    const held = version
      ? [...(await itemsAt(ctx, versions, version.number, items, evolutions)).values()]
      : items;
    const rank = (item: Stored) => lists.findIndex((section) => section.id === item.section.id);
    const sorted = [...held].sort((a, b) => rank(a) - rank(b) || byKey(a.key, b.key));
    const groupTitleOf = (item: Stored) =>
      (file.sections[item.section.id] ?? []).find((known) => known.id === item.data.group)?.title ??
      null;
    return {
      sections: lists.map((section) => ({ id: section.id, title: ctx.t(section.title) })),
      groups: Object.values(file.sections)
        .flat()
        .map((group) => ({ id: group.id, title: group.title })),
      items: sorted.map((item) => ({
        id: item.key,
        section: item.section.id,
        title: titleOf(item.definition, item.data, item.key),
        summary: summaryOf(item.definition, item.data),
        group: groupTitleOf(item) === null ? null : text(item.data.group),
        sheet: saidSheet(ctx, sheetOf(item.definition, item.data, groupTitleOf(item))),
      })),
      measures: measuresOf(sorted),
    };
  }

  const summaryOperations = definition.summary
    ? deliverableSummaryOperations(
        {
          module,
          deliverable,
          read,
          write,
          clientRead,
          kind: summaryKind,
          contentAt,
          logOf,
        },
        definition.summary,
      )
    : [];

  // --- The Framing folder's part ---------------------------------------------------------------------------------

  const framingState = defineFramingState({
    module,
    permission: read,
    async run({ input, ctx }) {
      const [{ version }, items, file, writing] = await Promise.all([
        versionFacts(ctx, input.version),
        storedItems(ctx),
        groupsFile(ctx),
        isWriting(ctx),
      ]);
      const mine = inVersion(items, version?.number);
      const grouped = Object.values(file.sections).some((groups) => groups.length > 0);
      return {
        version: version?.number ?? null,
        started: mine.length > 0 || grouped,
        items: mine.length,
        toReview: mine.filter((item) => item.data.toReview === true).length,
        writing,
        measures: measuresOf(mine),
      };
    },
  });

  const proposalOperations = definition.proposal
    ? deliverableProposalOperations(
        {
          module,
          deliverable,
          write,
          lists,
          items: itemDefinitions,
          groupsFile,
          writeGroups,
          checkedFields: (kind, data) =>
            checkedFields(itemDefinitions.get(kind) as DeliverableItemDefinition, data),
          refuseSettled,
          keyOf: (kind, data, used) => {
            const item = itemDefinitions.get(kind) as DeliverableItemDefinition;
            const key = (item.keyOf ?? defaultKey)(data, used);
            if (!used.includes(key)) return key;
            let rank = 2;
            while (used.includes(`${key}_${rank}`)) rank += 1;
            return `${key}_${rank}`;
          },
          logOf,
        },
        definition.proposal,
      )
    : undefined;

  const operations: AnyOperation[] = [
    overview,
    groupsOperation,
    itemsOperation,
    itemOperation,
    createItem,
    updateItem,
    moveItem,
    deleteItem,
    createGroup,
    updateGroup,
    deleteGroup,
    reviewSummary,
    reviewGroups,
    acceptGroup,
    reviewProposal,
    acceptProposed,
    dismissProposed,
    diff,
    framingState,
    ...(proposalOperations ? [proposalOperations.propose, proposalOperations.proposal] : []),
    ...summaryOperations,
  ];

  return Object.freeze({
    module,
    deliverable,
    permissions: summarised ? [read, write, clientRead] : [read, write],
    entities: [
      groupsKind,
      ...definition.items.map((item) => item.kind),
      ...(summarised ? [summaryKind] : []),
    ].map((kind) => ({ kind })),
    operations,
    review: {
      deliverable,
      summary: reviewSummary.id,
      groups: reviewGroups.id,
      acceptGroup: acceptGroup.id,
      proposal: reviewProposal.id,
      acceptProposal: acceptProposed.id,
      dismissProposal: dismissProposed.id,
    },
    versionChanges: { deliverable, diff: diff.id },
    framing: {
      deliverable,
      state: framingState.id,
      items: lists.map((section) => ({ kind: section.item, open: `/${section.id}/{group}/{key}` })),
      app,
    },
  });
}

/** An item's own fields, without its review envelope. */
function stripEnvelope(data: ItemData): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).filter(([key]) => !ENVELOPE.has(key)));
}

/** An item's review envelope (and its group), kept as it is when a person changes its fields. */
function envelopeOf(data: ItemData): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).filter(([key]) => ENVELOPE.has(key)));
}

// ---------------------------------------------------------------------------------------------------------------------
// The window's routes.

/**
 * The group segment of a window's path for the items in no group: all of a flat section's (`/samples/-/demo`), or the
 * ones left out of a grouped section's groups. A group's id never is `-`.
 */
export const DELIVERABLE_NO_GROUP = "-";

/**
 * The routes of a deliverable's window (`DeliverableWindow` of `@koklo/shell`): the first section, a section (its
 * groups, or a flat section's items), a group's items, and an item's page. A module spreads them into its app's
 * `routes`, with its screen's loader.
 */
export function deliverableRoutes(load: LoadComponent): AppRoute[] {
  return ["/", "/$section", "/$section/$group", "/$section/$group/$item"].map((path) => ({
    path,
    load,
  }));
}
