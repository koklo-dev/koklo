import type { AnyModule, Translate } from "@koklo/kit";
import type { ShellAppStatus } from "@koklo/shell";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { sharedQuery } from "../lib/shared-reads.ts";

export const ACCEPTANCE = "acceptance";
const TICKETS = "tickets";

/** What the tiles' lines need of `acceptance.overview` (KO-1012). */
export interface AcceptanceCounts {
  readonly campaign: { readonly key: string } | null;
  readonly totals: { readonly passed: number; readonly total: number };
  readonly returns: { readonly blocking: number };
}

/**
 * The lines of the Recette and Tickets tiles while a campaign is open (board FinBureauRecette): "90 sur 96 passés", and
 * "1 anomalie ouverte" while a blocking defect is. Nothing before a campaign.
 */
export function acceptanceLines(
  t: Translate,
  overview: AcceptanceCounts | undefined,
): Record<string, ShellAppStatus> {
  if (!overview?.campaign) return {};
  const { passed, total } = overview.totals;
  const blocking = overview.returns.blocking;
  return {
    [ACCEPTANCE]: { line: t("acceptance.tile.checks", { passed, total }) },
    ...(blocking > 0
      ? { [TICKETS]: { line: t("acceptance.tile.defects", { count: blocking }) } }
      : {}),
  };
}

/**
 * The tiles' lines of the project desktop at stage `acceptance` (KO-1012): `acceptance.overview` read with the very input
 * of the Acceptance window and of the project card, so one `acceptance.changed` reads it once for all of them. Nothing
 * is asked before the stage, nor when the instance does not have the module.
 */
export function useAcceptanceTiles(
  projectId: string | undefined,
  version: string | undefined,
  stage: string | undefined,
  modules: readonly AnyModule[],
  t: Translate,
): Record<string, ShellAppStatus> {
  const present = modules.some((module) => module.id === ACCEPTANCE);
  const read = useQuery({
    ...sharedQuery<AcceptanceCounts>("acceptance.overview", {
      projectId,
      ...(version ? { versionId: version } : {}),
    }),
    enabled: projectId !== undefined && present && stage === "acceptance",
    // A refused or failed read leaves the tiles as they were: no line rather than an error.
    retry: false,
  });
  const data = stage === "acceptance" ? read.data : undefined;
  return useMemo(() => acceptanceLines(t, data), [t, data]);
}
