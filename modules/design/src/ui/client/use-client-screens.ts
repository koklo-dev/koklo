import { useModuleHost } from "@koklo/shell";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { ClientScreenState } from "../../domain/client.ts";
import type { SupportId } from "../../domain/spec.ts";

/** What `design.clientScreens` gives (KO-710). */
export interface ClientScreensRead {
  readonly shared: boolean;
  readonly version: string | null;
  readonly counts: {
    readonly total: number;
    readonly validated: number;
    readonly toValidate: number;
  };
  readonly validatesOn: readonly SupportId[];
  /** She validates screens (KO-808): the client side, not a Viewer. */
  readonly canValidate: boolean;
  /** The first screen waiting for her opinion. */
  readonly next: { readonly id: string; readonly title: string } | null;
  readonly journeys: readonly ClientScreensJourney[];
}

export interface ClientScreensJourney {
  readonly id: string | null;
  readonly title: string;
  readonly screens: readonly ClientScreenRow[];
}

export interface ClientScreenRow {
  readonly id: string;
  readonly title: string;
  readonly purpose: string;
  readonly state: ClientScreenState;
}

export type ClientScreensLoad =
  | { readonly phase: "loading" }
  | { readonly phase: "failed" }
  | { readonly phase: "ready"; readonly read: ClientScreensRead };

type Call = (operation: string, input: unknown) => Promise<unknown>;

/** One read of her screens per project, shared by the window's pages and its sidebar section (drawn apart). */
interface Entry {
  load: ClientScreensLoad;
  pending: Promise<void> | null;
  readonly listeners: Set<() => void>;
}

const entries = new Map<string, Entry>();
const LOADING: ClientScreensLoad = { phase: "loading" };

function entryOf(projectId: string): Entry {
  let entry = entries.get(projectId);
  if (!entry) {
    entry = { load: LOADING, pending: null, listeners: new Set() };
    entries.set(projectId, entry);
  }
  return entry;
}

function set(entry: Entry, load: ClientScreensLoad) {
  entry.load = load;
  for (const listener of entry.listeners) listener();
}

/** Reads her screens again; `quiet` keeps what is shown while it reads. A read already running is the one awaited. */
export function readClientScreens(call: Call, projectId: string, quiet = false): Promise<void> {
  const entry = entryOf(projectId);
  if (entry.pending) return entry.pending;
  if (!quiet || entry.load.phase !== "ready") set(entry, LOADING);
  entry.pending = call("design.clientScreens", { projectId })
    .then(
      (read) => set(entry, { phase: "ready", read: read as ClientScreensRead }),
      () => {
        if (!quiet || entry.load.phase !== "ready") set(entry, { phase: "failed" });
      },
    )
    .finally(() => {
      entry.pending = null;
    });
  return entry.pending;
}

/** Forgets every read (a test starts afresh). */
export function forgetClientScreens(): void {
  entries.clear();
}

/** Her screens in the open project, read once on first use; `reload` reads them again. */
export function useClientScreens(): {
  load: ClientScreensLoad;
  reload(quiet?: boolean): Promise<void>;
} {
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
      void readClientScreens(host.call, host.projectId);
    }
  }, [host]);
  const reload = useCallback(
    (quiet = false) =>
      host.projectId ? readClientScreens(host.call, host.projectId, quiet) : Promise.resolve(),
    [host],
  );
  return { load, reload };
}
