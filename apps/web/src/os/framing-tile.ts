import type { AnyModule, Translate } from "@koklo/kit";
import { ORPCError } from "@orpc/client";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { sharedQuery } from "../lib/shared-reads.ts";

export const FRAMING = "framing";

/** What the tile's line needs of `framing.overview`. */
export interface FramingCounts {
  readonly frozen: number;
  readonly total: number;
  readonly deliverables: readonly { readonly state: string }[];
}

/** "À commencer", "aucun figé", "3 figés sur 6", "6 figés" (boards FinBureauCadrage, FinCadrageBureau). */
export function framingLine(t: Translate, { frozen, total, deliverables }: FramingCounts): string {
  if (frozen > 0 && frozen === total) return t("framing.tile.all", { count: frozen });
  if (frozen > 0) return t("framing.tile.partial", { frozen, total });
  return t(
    deliverables.some((line) => line.state === "in_progress")
      ? "framing.tile.noneFrozen"
      : "framing.tile.todo",
  );
}

/**
 * The Framing tile of the project desktop (KO-402): its line, and whether it is left out. It shows only once
 * `framing.overview` has answered: not while it loads, and not when the server refuses the person (no `framing.read`, or
 * the module is off in the project's space). Nothing is asked when the instance does not have the module.
 */
export function useFramingTile(
  projectId: string | undefined,
  modules: readonly AnyModule[],
  t: Translate,
): { readonly line: string | undefined; readonly hidden: boolean } {
  const present = modules.some((module) => module.id === FRAMING);
  // Shared with the Framing folder and the windows reading the overview (KO-1280); refused by the rate limit, it is
  // tried again after the delay the API asks, keeping the line meanwhile.
  const read = useQuery({
    ...sharedQuery<FramingCounts>("framing.overview", { projectId }),
    enabled: projectId !== undefined && present,
  });
  const line = read.data ? framingLine(t, read.data) : undefined;
  // A later read that is refused hides it too, although the earlier answer is still held.
  const refused = read.error instanceof ORPCError && read.error.code === "FORBIDDEN";
  const hidden = read.data === undefined || refused;
  return useMemo(() => ({ line, hidden }), [line, hidden]);
}
