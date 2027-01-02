import { type OperationContext, type RowOf, type Translate, z } from "@koklo/kit";
import { ticketsScreenChecks } from "../db/tables.ts";
import { DRIFT_KINDS, failedDrift, SUPPORTS, type Support } from "../domain/screen.ts";

/** The drift above which the check fails when the Design's sheet cannot say (its `driftLimit`). */
export const DEFAULT_DRIFT_LIMIT = 4;

export type ScreenRow = RowOf<typeof ticketsScreenChecks>;

/**
 * Each ticket's last screen pushed, support by support (KO-908): the latest row of each support, by ticket id. A ticket
 * never pushed is absent.
 */
export async function latestScreens(ctx: OperationContext, ticketIds: readonly string[]) {
  const latest = new Map<string, Map<string, ScreenRow>>();
  if (ticketIds.length === 0) return latest;
  const rows = await ctx.db.select(ticketsScreenChecks, {
    where: { ticketId: [...ticketIds] },
    orderBy: [{ column: "pushedAt", direction: "desc" }],
  });
  for (const row of rows) {
    const supports = latest.get(row.ticketId) ?? new Map<string, ScreenRow>();
    if (!supports.has(row.support)) supports.set(row.support, row);
    latest.set(row.ticketId, supports);
  }
  return latest;
}

/** The drift a card and the Sprints page show (`Écart de 6 px avec l’écran validé`): the largest failed one, or null. */
export const driftOfScreens = (supports: ReadonlyMap<string, ScreenRow> | undefined) =>
  supports ? failedDrift([...supports.values()]) : null;

/**
 * A screen check's message in the reader's language, the element it names first rendered from its role and text
 * (`le bouton « Continuer »`): the stored parameters stay free of any language.
 */
export function sayScreen(
  t: Translate,
  key: string,
  params: Readonly<Record<string, string | number>> = {},
): string {
  if (typeof params.role !== "string" || typeof params.text !== "string") return t(key, params);
  const element = t("tickets.element.named", { role: params.role, text: params.text });
  return t(key, { ...params, element });
}

/** `Le bouton « Continuer »`: a sentence starts with a capital. */
export const capitalized = (text: string, locale: string) =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/** The fix asked of the agent: each drifting element or missing key of the last screens, in the reader's language. */
export function fixOf(ctx: OperationContext, rows: readonly ScreenRow[]) {
  const asked = rows.filter((row) => row.fixRequestedAt && !row.passed);
  if (asked.length === 0) return null;
  const at = asked.reduce(
    (latest, row) =>
      (row.fixRequestedAt as Date) > latest ? (row.fixRequestedAt as Date) : latest,
    asked[0]?.fixRequestedAt as Date,
  );
  const elements = asked.flatMap((row) => [
    ...row.drifts.map((item) => ({
      support: row.support as Support,
      key: item.key,
      kind: item.kind,
      pixels: item.pixels,
      text: sayScreen(ctx.t, "tickets.fix.summary", {
        role: item.role,
        text: item.text,
        pixels: item.pixels,
        kind: item.kind,
        support: row.support,
      }),
    })),
    ...row.missing.map((item) => ({
      support: row.support as Support,
      key: item.key,
      kind: "missing" as const,
      pixels: null,
      text: sayScreen(ctx.t, "tickets.fix.missing", {
        role: item.role,
        text: item.text,
        support: row.support,
      }),
    })),
  ]);
  return { requestedAt: at.toISOString(), limit: asked[0]?.limit ?? DEFAULT_DRIFT_LIMIT, elements };
}

/** The fix asked of the agent, as `tickets.mine` and `tickets.brief` give it; null when none waits. */
export const FixOut = z
  .object({
    requestedAt: z.string(),
    limit: z.number().int(),
    /** Each element to fix: support, key, how it drifts (or `missing`) and by how much, and what to say of it. */
    elements: z.array(
      z.object({
        support: z.enum(SUPPORTS),
        key: z.string(),
        kind: z.enum([...DRIFT_KINDS, "missing"]),
        pixels: z.number().int().nullable(),
        text: z.string(),
      }),
    ),
  })
  .nullable();

/** The fixes waiting on tickets, by ticket id. */
export async function fixesOf(ctx: OperationContext, ticketIds: readonly string[]) {
  const latest = await latestScreens(ctx, ticketIds);
  const fixes = new Map<string, z.infer<typeof FixOut>>();
  for (const [ticketId, supports] of latest) {
    const fix = fixOf(ctx, [...supports.values()]);
    if (fix) fixes.set(ticketId, fix);
  }
  return fixes;
}
