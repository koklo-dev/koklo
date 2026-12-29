import { useModuleHost } from "@koklo/shell";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { ClientGroupState } from "../../domain/client.ts";

/** What `functional.clientSpec` gives (KO-507). */
export interface ClientSpec {
  readonly version: string | null;
  readonly state: string | null;
  readonly submitted: { readonly at: string; readonly by: string | null } | null;
  readonly canValidate: boolean;
  readonly groups: readonly ClientGroup[];
}

export interface ClientGroup {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly state: ClientGroupState;
  readonly validated: {
    readonly at: string;
    readonly by: string | null;
    readonly mine: boolean;
  } | null;
  readonly features: readonly ClientFeature[];
}

export interface ClientFeature {
  readonly title: string;
  readonly summary: string;
  readonly criteria: readonly string[];
}

export type ClientSpecLoad =
  | { readonly phase: "loading" }
  | { readonly phase: "failed" }
  | { readonly phase: "ready"; readonly spec: ClientSpec };

type Call = (operation: string, input: unknown) => Promise<unknown>;

/**
 * One read of the client's spec per project, shared by the window's screen and its sidebar section (they are drawn
 * apart): a validation read once updates both. A failed read stays failed until someone reads again.
 */
interface Entry {
  load: ClientSpecLoad;
  /** The read under way, so two parts asking at once share it. */
  pending: Promise<void> | null;
  readonly listeners: Set<() => void>;
}

const entries = new Map<string, Entry>();
const LOADING: ClientSpecLoad = { phase: "loading" };

function entryOf(projectId: string): Entry {
  let entry = entries.get(projectId);
  if (!entry) {
    entry = { load: LOADING, pending: null, listeners: new Set() };
    entries.set(projectId, entry);
  }
  return entry;
}

function set(entry: Entry, load: ClientSpecLoad) {
  entry.load = load;
  for (const listener of entry.listeners) listener();
}

/** Reads the spec again; `quiet` keeps what is shown while it reads (after a validation). */
export function readClientSpec(call: Call, projectId: string, quiet = false): Promise<void> {
  const entry = entryOf(projectId);
  if (entry.pending) return entry.pending;
  if (!quiet || entry.load.phase !== "ready") set(entry, LOADING);
  entry.pending = call("functional.clientSpec", { projectId })
    .then(
      (spec) => set(entry, { phase: "ready", spec: spec as ClientSpec }),
      () => {
        // A failed quiet read keeps what was read.
        if (!quiet || entry.load.phase !== "ready") set(entry, { phase: "failed" });
      },
    )
    .finally(() => {
      entry.pending = null;
    });
  return entry.pending;
}

/** Forgets every read (a test starts afresh). */
export function forgetClientSpecs(): void {
  entries.clear();
}

/** The client's spec of the open project, read once on first use; `reload` reads it again. */
export function useClientSpec(): { load: ClientSpecLoad; reload(quiet?: boolean): Promise<void> } {
  const host = useModuleHost();
  const projectId = host.projectId ?? "";
  const subscribe = useCallback(
    (listener: () => void) => {
      const entry = entryOf(projectId);
      entry.listeners.add(listener);
      return () => entry.listeners.delete(listener);
    },
    [projectId],
  );
  const load = useSyncExternalStore(subscribe, () => entryOf(projectId).load);
  useEffect(() => {
    if (!host.projectId) return;
    const entry = entryOf(host.projectId);
    if (entry.load.phase === "loading" && !entry.pending) {
      void readClientSpec(host.call, host.projectId);
    }
  }, [host]);
  const reload = useCallback(
    (quiet = false) =>
      host.projectId ? readClientSpec(host.call, host.projectId, quiet) : Promise.resolve(),
    [host],
  );
  return { load, reload };
}
