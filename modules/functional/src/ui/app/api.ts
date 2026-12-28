import type { ModuleHost } from "@koklo/shell";
import type { RunOut } from "../../operations/run.ts";
import type { FeatureOut } from "../../operations/shared.ts";

/** What the screens read, as `functional.list` and `functional.get` give it. */
export interface SpecVersion {
  readonly number: string;
  readonly current: boolean;
  readonly signed: boolean;
}

export type FeatureState = "to_review" | "written" | "frozen";

export interface GroupLine {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly version: number | null;
  readonly featureCount: number;
  readonly criteriaCount: number;
  readonly state: "empty" | "to_review" | "written" | "frozen";
  /** Holds a feature of a signed version: the group cannot be deleted. */
  readonly signed: boolean;
}

export interface FeatureLine {
  readonly id: string;
  readonly group: string;
  readonly title: string;
  readonly summary: string;
  readonly criteriaCount: number;
  readonly plannedFor: string | null;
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

export interface FeatureDetail {
  readonly canWrite: boolean;
  readonly versions: readonly SpecVersion[];
  readonly feature: FeatureOut;
  readonly state: FeatureState;
}

/** The module's operations for the open project. */
export function functionalApi(host: ModuleHost) {
  const projectId = host.projectId ?? "";
  const call = <Out>(operation: string, input: object) =>
    host.call<Out>(`functional.${operation}`, { projectId, ...input });
  return {
    list: (request: ListRequest = {}) => call<Spec>("list", request),
    search: (query: string, page: number) => call<Found>("search", { query, page }),
    get: (feature: string) => call<FeatureDetail>("get", { feature }),
    createGroup: (input: { title: string; description: string }) =>
      call<{ group: { id: string } }>("createGroup", input),
    updateGroup: (input: object) => call<{ group: { version: number } }>("updateGroup", input),
    deleteGroup: (input: object) => call("deleteGroup", input),
    createFeature: (input: { group: string; title: string; summary: string }) =>
      call<{ feature: FeatureOut }>("createFeature", input),
    updateFeature: (input: object) => call<{ feature: FeatureOut }>("updateFeature", input),
    moveFeature: (input: object) => call<{ feature: FeatureOut }>("moveFeature", input),
    deleteFeature: (input: object) => call("deleteFeature", input),
    propose: (input: ProposeRequest) => call<{ runId: string }>("propose", input),
    stopProposal: (runId: string) => call<{ written: number }>("stopProposal", { runId }),
    keepProposed: (input: object) => call<{ feature: FeatureOut }>("keepProposed", input),
    dismissProposed: (input: object) => call("dismissProposed", input),
  };
}
export type FunctionalApi = ReturnType<typeof functionalApi>;
export type { FeatureOut, RunOut };
