import type { MonthlyUsage, TeamSummary } from "@koklo/contract";
import { createContext, useContext } from "react";

/** One thing that waits for a decision in the organization's projects, or in the organization itself. */
export interface OrgDecision {
  readonly id: string;
  /** A Material Symbols icon. */
  readonly icon: string;
  readonly title: string;
  /** Where it sits, as the second line of the row: the app, then what is wrong. */
  readonly detail: string;
  /** The app a click opens, and the path inside its window. */
  readonly app: string;
  readonly path?: string;
}

/**
 * What the organization's widgets show (KO-105): every field is `undefined` while it loads. The desktop fills it from
 * the operations `projects.list`, `team.summary` and `agent.monthlyUsage`; /dev/shell fills it with the boards' data.
 */
export interface OrgData {
  readonly organization: { readonly name: string; readonly address: string };
  /** An Owner or an Admin: who creates projects, invites and sets keys. */
  readonly canManage: boolean;
  readonly hasAiKey: boolean;
  readonly projectCount: number | undefined;
  readonly team: TeamSummary | undefined;
  readonly usage: MonthlyUsage | undefined;
  readonly decisions: readonly OrgDecision[] | undefined;
  /** What could not be loaded, each with the way to try again: a card says so instead of showing a false "nothing". */
  readonly failures?: Partial<Record<"team" | "usage" | "decisions", { retry(): void }>>;
}

const OrgDataContext = createContext<OrgData | null>(null);

export const OrgDataProvider = OrgDataContext.Provider;

export function useOrgData(): OrgData {
  const value = useContext(OrgDataContext);
  if (!value)
    throw new Error("The organization's widgets need an OrgDataProvider around the desktop.");
  return value;
}
