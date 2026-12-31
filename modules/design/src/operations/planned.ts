/**
 * The screens as the versions hold them (KO-708, ADR 0003): what the reads and writes of the Design share. A screen is
 * planned for a version like a feature; its changes for later versions are evolutions.
 */
import type { KitSpecVersion, OperationContext } from "@koklo/kit";
import { z } from "@koklo/kit";
import { SCREEN_KIND, type Screen } from "../domain/spec.ts";
import type { PlannedScreen, ScreenEvolution, VersionLine } from "../domain/versions.ts";

const VERSION = /^v?\d+\.\d+\.\d+$/;

/** `0.2.0` or `v0.2.0`, given without the `v`. */
export const VersionNumber = z
  .string()
  .trim()
  .regex(VERSION, "A version number such as 0.2.0")
  .transform((value) => value.replace(/^v/, ""));

/** The project's versions, lowest first, as the Design reads them: signed, or with the Design frozen for them. */
export const versionLines = async (ctx: OperationContext): Promise<VersionLine[]> =>
  linesOf(await ctx.spec.versions());

/** The Kit's versions as the Design reads them. */
export const linesOf = (versions: readonly KitSpecVersion[]): VersionLine[] =>
  versions.map((version) => ({
    number: version.number,
    signed: version.signed,
    current: version.current,
    ...(version.followed === undefined ? {} : { followed: version.followed }),
    frozen: version.deliverables?.design === "frozen",
  }));

/** The version a page shows when none is asked: the one the person's desktop follows, else the current one. */
export const defaultVersionOf = (versions: readonly VersionLine[]): string | null =>
  (versions.find((version) => version.followed) ?? versions.find((version) => version.current))
    ?.number ?? null;

/** The screens with where each is planned and its element version. */
export async function storedScreens(ctx: OperationContext): Promise<PlannedScreen[]> {
  return (await ctx.spec.list(SCREEN_KIND)).map((item) => ({
    ...(item.data as unknown as Screen),
    plannedFor: item.plannedFor,
    version: item.version,
  }));
}

/** The screens' planned changes for later versions (ADR 0003); none in a project without versions. */
export async function storedEvolutions(
  ctx: OperationContext,
  versions: readonly VersionLine[],
): Promise<ScreenEvolution[]> {
  if (versions.length === 0) return [];
  return (await ctx.spec.evolutions(SCREEN_KIND)).map((item) => ({
    id: item.key,
    at: item.version,
    data: item.data as unknown as Screen,
    revision: item.revision,
  }));
}
