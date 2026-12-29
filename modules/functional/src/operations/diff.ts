import {
  defineOperation,
  type KitSpecVersion,
  NotFound,
  type OperationContext,
  versionDiffInput,
  versionDiffOutput,
  versionRequestsInput,
  versionRequestsOutput,
} from "@koklo/kit";
import { functionalChangeRequests } from "../db/tables.ts";
import { diffFeatures, type Requested } from "../domain/diff.ts";
import type { Feature } from "../domain/spec.ts";
import { worksOnIt } from "./read.ts";
import {
  featureAt,
  historyOf,
  rankOf,
  storedEvolutions,
  storedFeatures,
  storedGroups,
  storedSnapshots,
} from "./shared.ts";
import { projectOf } from "./validation-store.ts";

/** The version a read names (`v0.2.0` or `0.2.0`); NotFound when the project has none of that number. */
function versionCalled(versions: readonly KitSpecVersion[], number: string): KitSpecVersion {
  const wanted = number.trim().replace(/^v/, "");
  const found = versions.find((version) => version.number === wanted);
  if (!found) throw new NotFound({ message: `The project has no version ${wanted}` });
  return found;
}

/**
 * The features a version planned it asked for (KO-607): the change requests whose answer planned them in it, with who
 * asked and when, by feature number.
 */
async function requestedIn(
  ctx: OperationContext,
  version: string,
): Promise<ReadonlyMap<string, Requested>> {
  const rows = await ctx.db.unscoped().select(functionalChangeRequests, {
    where: { ...projectOf(ctx), plannedVersion: version },
    orderBy: [{ column: "createdAt", direction: "asc" }],
  });
  const people = [...new Set(rows.flatMap((row) => (row.userId ? [row.userId] : [])))];
  const names = await ctx.people.names(people);
  const requested = new Map<string, Requested>();
  for (const row of rows) {
    if (!row.plannedFeatureId || requested.has(row.plannedFeatureId)) continue;
    requested.set(row.plannedFeatureId, {
      by: (row.userId && names.get(row.userId)) || null,
      at: row.createdAt.toISOString(),
    });
  }
  return requested;
}

/**
 * The resolved content of each version (ADR 0003): a signed version as the client signed it (its snapshot), any other
 * one computed from the features planned for it or a lower version, each in its state there.
 */
async function contents(ctx: OperationContext, versions: readonly KitSpecVersion[]) {
  const [features, evolutions, snapshots] = await Promise.all([
    storedFeatures(ctx),
    storedEvolutions(ctx),
    storedSnapshots(ctx, versions),
  ]);
  const history = historyOf(features, evolutions, versions, snapshots);
  return (number: string): Feature[] => {
    const signed = snapshots.get(number);
    if (signed) return [...signed.values()];
    const rank = rankOf(versions, number);
    return history.features
      .filter((feature) => {
        const base = rankOf(versions, feature.plannedFor);
        return base !== -1 && base <= rank;
      })
      .map((feature) => featureAt(feature, history.evolutions, versions, number).feature);
  };
}

export const diffVersions = defineOperation({
  id: "functional.diff",
  summary:
    "What changes in the Functional spec from one version to another (`from` such as 0.1.0, `to` such as 0.2.0; any two versions): the features new in `to`, those modified (which of their criteria were added, removed or rewritten, and which of their title, summary, description or group changed) and those retired, each with its group, its criteria on both sides, whether the client asked for it, and its sheet. A signed version is read as the client signed it. Unchanged features are left out. Team only.",
  permission: "functional.read",
  effect: "read",
  input: versionDiffInput,
  output: versionDiffOutput,
  async run({ input, ctx }) {
    if (!(await worksOnIt(ctx))) throw new NotFound();
    const versions = await ctx.spec.versions();
    const from = versionCalled(versions, input.from);
    const to = versionCalled(versions, input.to);
    if (from.number === to.number) return { from: from.number, to: to.number, changes: [] };
    const [contentOf, groups, requested] = await Promise.all([
      contents(ctx, versions),
      storedGroups(ctx),
      requestedIn(ctx, to.number),
    ]);
    const rank = new Map(groups.map((group, index) => [group.id, index]));
    const changes = diffFeatures(contentOf(from.number), contentOf(to.number), {
      groupTitle: (id) => groups.find((group) => group.id === id)?.title ?? id,
      groupRank: (id) => rank.get(id) ?? groups.length,
      requested,
      open: (id, side) => ({
        app: "functional",
        path: `/feature/${encodeURIComponent(id)}?at=${side === "to" ? to.number : from.number}`,
      }),
    });
    return { from: from.number, to: to.number, changes };
  },
});

export const requestedFeatures = defineOperation({
  id: "functional.requested",
  summary:
    "The features a version holds because the client asked for them (`version`, such as 0.2.0): each change request whose answer planned it in that version, as a modification of a feature or a new one, with who asked and when. Team only.",
  permission: "functional.read",
  effect: "read",
  input: versionRequestsInput,
  output: versionRequestsOutput,
  async run({ input, ctx }) {
    if (!(await worksOnIt(ctx))) throw new NotFound();
    const version = versionCalled(await ctx.spec.versions(), input.version);
    const requested = await requestedIn(ctx, version.number);
    return {
      requested: [...requested].map(([id, asked]) => ({ id, by: asked.by, at: asked.at })),
    };
  },
});
