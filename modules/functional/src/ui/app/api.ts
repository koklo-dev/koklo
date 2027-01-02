import { type ModuleHost, readOf } from "@koklo/shell";
import type { RunOut } from "../../operations/run.ts";
import type { FeatureOut } from "../../operations/shared.ts";

/** What the screens read, as `functional.list` and `functional.get` give it. */
export interface SpecVersion {
  readonly number: string;
  readonly current: boolean;
  readonly signed: boolean;
  /** The Functional spec is frozen for it (KO-407). */
  readonly frozen?: boolean;
  /** The Functional spec is set aside for it. */
  readonly dismissed?: boolean;
}

/** Nothing is planned, changed or removed in a signed or frozen version. */
export const isLockedVersion = (version: SpecVersion): boolean =>
  version.signed || version.frozen === true;

/** What the window reads of `framing.overview` (the framing module's operation). */
export interface Framing {
  readonly deliverables: readonly {
    readonly id: string;
    readonly changed?: {
      readonly by: string | null;
      readonly at: string;
      readonly reason: string | null;
    };
  }[];
  readonly canManage: boolean;
  readonly client: string | null;
  readonly functional: { readonly features: number; readonly criteria: number } | null;
}

export type FeatureState = "to_review" | "written" | "frozen";

export interface GroupLine {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly version: number | null;
  readonly featureCount: number;
  readonly criteriaCount: number;
  readonly state: "empty" | "to_review" | "reviewed" | "written" | "frozen";
  /** Holds a feature of a signed or frozen version: it cannot be renamed or deleted. */
  readonly locked: boolean;
}

export interface FeatureLine {
  readonly id: string;
  readonly group: string;
  readonly title: string;
  readonly summary: string;
  readonly criteriaCount: number;
  readonly plannedFor: string | null;
  /** The versions a modification of it is planned for (KO-604), lowest first. */
  readonly evolvedIn?: readonly string[];
  readonly state: FeatureState;
}

export interface Spec {
  readonly canWrite: boolean;
  readonly versions: readonly SpecVersion[];
  readonly groups: readonly GroupLine[];
  readonly features: readonly FeatureLine[];
  /** The version the list is filtered on; null when it is not. */
  readonly version: string | null;
  readonly total: number;
  readonly page: number;
  /** Features Koklo proposed and nobody kept yet. */
  readonly toReview: number;
  /** The latest run of Koklo's proposal, with its progress (KO-405). */
  readonly proposal: RunOut | null;
}

/** A line of the results page, as `functional.search` gives it. */
export interface FoundFeature {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly group: string;
  readonly groupTitle: string;
  readonly plannedFor: string | null;
  readonly state: FeatureState;
}

export interface Found {
  readonly features: readonly FoundFeature[];
  readonly total: number;
  readonly groupCount: number;
  readonly page: number;
}

/** What `functional.propose` is asked for. */
export interface ProposeRequest {
  readonly mode: "essential" | "questions" | "complete" | "further" | "resume";
  readonly instruction?: string;
  readonly runId?: string;
  readonly answers?: readonly string[];
}

/** What `functional.list` is asked for. */
export interface ListRequest {
  readonly group?: string;
  readonly version?: string;
  readonly page?: number;
  readonly pageSize?: number;
}

/** A modification of a feature planned for a later version (KO-604). */
export interface PlannedChange {
  readonly version: string;
  /** What it changes, in one line. */
  readonly line: string;
  readonly revision: number;
}

export interface FeatureDetail {
  readonly canWrite: boolean;
  readonly versions: readonly SpecVersion[];
  /** As it is in its own version, or (`at`) as it will be in a later one, `version` then its modification's. */
  readonly feature: FeatureOut;
  readonly state: FeatureState;
  /** The version the sheet is read at; null: the feature's own. */
  readonly at?: string | null;
  readonly changes?: readonly PlannedChange[];
  /** The versions a modification may still be planned for. */
  readonly plannable?: readonly string[];
}

/** The module's operations for the open project. */
export function functionalApi(host: ModuleHost) {
  const projectId = host.projectId ?? "";
  const call = <Out>(operation: string, input: object) =>
    host.call<Out>(`functional.${operation}`, { projectId, ...input });
  const framing = <Out>(operation: string, input: object = {}) =>
    host.call<Out>(`framing.${operation}`, { projectId, ...input });
  return {
    // Shared with the desktop and the other windows reading the overview (KO-1280).
    framing: () => readOf(host)<Framing>("framing.overview", { projectId }),
    freeze: () => framing("freeze", { deliverable: "functional" }),
    reopen: () => framing("reopen", { deliverable: "functional" }),
    dismiss: (reason: string) => framing("dismiss", { deliverable: "functional", reason }),
    restore: () => framing("restore", { deliverable: "functional" }),
    list: (request: ListRequest = {}) => call<Spec>("list", request),
    search: (query: string, page: number) => call<Found>("search", { query, page }),
    get: (feature: string, at?: string | null) =>
      call<FeatureDetail>("get", { feature, ...(at ? { at } : {}) }),
    createGroup: (input: { title: string; description: string }) =>
      call<{ group: { id: string } }>("createGroup", input),
    updateGroup: (input: object) => call<{ group: { version: number } }>("updateGroup", input),
    deleteGroup: (input: object) => call("deleteGroup", input),
    createFeature: (input: {
      group: string;
      title: string;
      summary: string;
      plannedFor?: string;
    }) => call<{ feature: FeatureOut }>("createFeature", input),
    updateFeature: (input: object) => call<{ feature: FeatureOut }>("updateFeature", input),
    moveFeature: (input: object) => call<{ feature: FeatureOut }>("moveFeature", input),
    deleteFeature: (input: object) => call("deleteFeature", input),
    removeEvolution: (input: { feature: string; forVersion: string; baseVersion: number }) =>
      call("removeEvolution", input),
    propose: (input: ProposeRequest) => call<{ runId: string }>("propose", input),
    stopProposal: (runId: string) => call<{ written: number }>("stopProposal", { runId }),
    acceptProposed: (input: { proposal: string; baseVersion: number }) =>
      call<{ version: number }>("acceptProposed", input),
    dismissProposed: (input: { proposal: string; baseVersion: number }) =>
      call("dismissProposed", input),
  };
}
export type FunctionalApi = ReturnType<typeof functionalApi>;
export type { FeatureOut, RunOut };
