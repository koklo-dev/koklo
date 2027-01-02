import type { OperationContext } from "@koklo/kit";
import { deliverySettings } from "../db/tables.ts";
import { DEFAULT_ENVIRONMENTS, type Environment } from "../domain/environments.ts";
import { codeRepositoryOf, environmentsFor } from "./shared.ts";

/** What Delivery knows of a project: the repository it follows and its environments. */
export interface DeliverySettings {
  readonly repository: string | null;
  readonly environments: readonly Environment[];
  readonly source: "technical" | "default";
}

/**
 * The project's settings read afresh for a person (the repository the Acceptance tried, else the project's; the
 * environments of the Technical deliverable of `version`), and kept in `delivery_settings` for GitHub's webhooks and the
 * site check, which run as the platform and read no other module. Written only when they changed.
 */
export async function refreshSettings(
  ctx: OperationContext,
  projectId: string,
  version: string | null,
): Promise<DeliverySettings> {
  const [repository, { environments, source }] = await Promise.all([
    codeRepositoryOf(ctx, projectId),
    environmentsFor(ctx, projectId, version),
  ]);
  const settings: DeliverySettings = { repository, environments, source };
  const [kept] = await ctx.db.select(deliverySettings, { where: { projectId }, limit: 1 });
  const same =
    kept &&
    kept.repository === repository &&
    kept.source === source &&
    JSON.stringify(kept.environments) === JSON.stringify(environments);
  if (same || ctx.actor.kind === "system") return settings;
  // A read may run outside a transaction: two readers at once keep one row (the unique index), the second one wins.
  if (kept) {
    await ctx.db.update(deliverySettings, { id: kept.id }, { repository, environments, source });
  } else {
    await ctx.db
      .insert(deliverySettings, { projectId, repository, environments, source })
      .catch(() => undefined);
  }
  return settings;
}

/** The settings as last read by a person; Koklo's defaults and no repository before anyone opened Delivery. */
export async function keptSettings(
  ctx: OperationContext,
  projectId: string,
  db: OperationContext["db"] = ctx.db,
): Promise<DeliverySettings> {
  const [kept] = await db.select(deliverySettings, {
    where: { organizationId: ctx.organizationId, projectId },
    limit: 1,
  });
  if (!kept) return { repository: null, environments: DEFAULT_ENVIRONMENTS, source: "default" };
  return {
    repository: kept.repository ?? null,
    environments: kept.environments.length > 0 ? kept.environments : DEFAULT_ENVIRONMENTS,
    source: kept.source === "technical" ? "technical" : "default",
  };
}
