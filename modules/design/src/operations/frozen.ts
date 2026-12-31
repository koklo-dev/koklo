/**
 * The Design frozen with its version (KO-711, board FinDesignFige). The Framing app freezes it (`framing.freeze`, its
 * `design` deliverable) once the four steps of `Comment se fait le Design` are done; the version keeps it frozen after
 * the client signs it. The Design's version is the current one (the lowest the client has not signed), else the last
 * one, as the overview reads it.
 */
import { Invalid, type KitSpecVersion, type OperationContext } from "@koklo/kit";

/** The version the Design works for: the current one, else the last one (every version signed). */
export const designVersionOf = (versions: readonly KitSpecVersion[]): KitSpecVersion | undefined =>
  versions.find((version) => version.current) ?? versions.at(-1);

export interface Frozen {
  /** `0.1.0`. */
  readonly version: string;
  /** When it was frozen (an ISO instant); null where the host does not say. */
  readonly at: string | null;
}

/** The Design's version when its Design is frozen; null otherwise. */
export function frozenOf(versions: readonly KitSpecVersion[]): Frozen | null {
  const version = designVersionOf(versions);
  if (version?.deliverables?.design !== "frozen") return null;
  return { version: version.number, at: version.deliverablesAt?.design ?? null };
}

/**
 * Refuses a change of the design system or the supports while the Design is frozen for its version (ADR 0003: what a
 * frozen or signed version holds no longer changes). A screen changes for a later version instead
 * (`design.updateScreen` with `versionId`); the design system and the supports have no per-version copy, so they wait
 * for the Design to be reopened (`framing.reopen`) or for a new version.
 */
export async function refuseFrozen(ctx: OperationContext): Promise<void> {
  const frozen = frozenOf(await ctx.spec.versions());
  if (!frozen) return;
  throw new Invalid({
    key: "design.error.frozen",
    params: { version: frozen.version },
    message: `The Design is frozen for v${frozen.version}: reopen it (framing.reopen) or open a new version to change the design system or the supports; a screen changes for a later version (design.updateScreen with versionId).`,
  });
}
