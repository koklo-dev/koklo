import type { ModuleHost } from "@koklo/shell";
import type { FeatureOut } from "../../operations/shared.ts";

/** What the screens read, as `functional.list` and `functional.get` give it. */
export interface SpecVersion {
  readonly number: string;
  readonly current: boolean;
  readonly signed: boolean;
}

export interface GroupLine {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly version: number | null;
  readonly featureCount: number;
  readonly criteriaCount: number;
}

export interface FeatureLine {
  readonly id: string;
  readonly group: string;
  readonly title: string;
  readonly summary: string;
  readonly criteriaCount: number;
  readonly plannedFor: string | null;
}

export interface Spec {
  readonly canWrite: boolean;
  readonly versions: readonly SpecVersion[];
  readonly groups: readonly GroupLine[];
  readonly features: readonly FeatureLine[];
}

export interface FeatureDetail {
  readonly canWrite: boolean;
  readonly versions: readonly SpecVersion[];
  readonly feature: FeatureOut;
}

/** The module's operations for the open project. */
export function functionalApi(host: ModuleHost) {
  const projectId = host.projectId ?? "";
  const call = <Out>(operation: string, input: object) =>
    host.call<Out>(`functional.${operation}`, { projectId, ...input });
  return {
    list: (version?: string) => call<Spec>("list", version ? { version } : {}),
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
  };
}
export type FunctionalApi = ReturnType<typeof functionalApi>;
export type { FeatureOut };
