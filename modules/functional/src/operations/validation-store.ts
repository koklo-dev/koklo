import type { KitSpecVersion, OperationContext } from "@koklo/kit";
import { clientVersionOf } from "../domain/client.ts";
import { byNumber } from "../domain/spec.ts";
import { storedGroups, versionContents } from "./shared.ts";

/**
 * What the client's validations (KO-507) and change requests (KO-508) share: the project of the call, the groups of a
 * version, and the version a read names.
 */

export function projectOf(ctx: OperationContext): { organizationId: string; projectId: string } {
  if (ctx.projectId === null) throw new Error("A validation is about a project.");
  return { organizationId: ctx.organizationId, projectId: ctx.projectId };
}

/**
 * The groups of the version she reads, each with the features of the version's content (ADR 0003: planned for it or a
 * lower version, each in its state there, KO-608); a group with none is left out. A signed version's features are as
 * she signed them (KO-605), whatever the working copy holds since.
 */
export async function versionGroups(ctx: OperationContext, version: string) {
  const versions = await ctx.spec.versions();
  const [groups, contentOf] = await Promise.all([
    storedGroups(ctx),
    versionContents(ctx, versions),
  ]);
  const planned = contentOf(version).sort(byNumber);
  return groups.flatMap((group) => {
    const own = planned.filter((feature) => feature.group === group.id);
    return own.length === 0 ? [] : [{ group, features: own }];
  });
}

/** The version named, or the one handed to the client; undefined when the project has neither. */
export function versionNamed(
  versions: readonly KitSpecVersion[],
  number: string | undefined,
): KitSpecVersion | undefined {
  if (number === undefined) return clientVersionOf(versions) ?? undefined;
  const wanted = number.replace(/^v/, "");
  return versions.find((version) => version.number === wanted);
}
