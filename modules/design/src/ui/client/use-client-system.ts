import { useModuleHost } from "@koklo/shell";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { ClientSystemState } from "../../domain/client.ts";

/** What `design.clientSystem` gives (KO-703). */
export interface ClientSystemRead {
  readonly state: ClientSystemState | null;
  readonly sent: { readonly at: string; readonly by: string | null } | null;
  readonly validated: {
    readonly at: string;
    readonly by: string | null;
    readonly mine: boolean;
  } | null;
  readonly canValidate: boolean;
  readonly canRequest: boolean;
  readonly agency: { readonly name: string; readonly elide: "yes" | "no" };
  readonly system: {
    readonly colors: readonly {
      readonly name: string;
      readonly value: string;
      readonly usage: string;
    }[];
    readonly typography: {
      readonly titles: ClientTypeface;
      readonly text: ClientTypeface;
      readonly sample: { readonly title: string; readonly text: string } | null;
    };
    readonly components: readonly { readonly name: string; readonly role: string }[];
  } | null;
  readonly changes: readonly ClientSystemChange[];
}

export interface ClientTypeface {
  readonly font: string;
  readonly fallback: string;
  readonly weight: number;
}

/** A change she asked for (KO-703). */
export interface ClientSystemChange {
  readonly id: string;
  readonly text: string;
  readonly at: string;
  readonly author: string | null;
  readonly mine: boolean;
  readonly open: boolean;
}

export type ClientSystemLoad =
  | { readonly phase: "loading" }
  | { readonly phase: "failed" }
  | { readonly phase: "ready"; readonly read: ClientSystemRead };

type Call = (operation: string, input: unknown) => Promise<unknown>;

/**
 * One read of "La charte" per project, shared by the window's page and its sidebar section (they are drawn apart): a
 * validation read once updates both. A read asked while another runs waits for it, then reads once more, so what it
 * gives is never older than the ask.
 */
interface Entry {
  load: ClientSystemLoad;
  pending: Promise<void> | null;
  again: Promise<void> | null;
  readonly listeners: Set<() => void>;
}

const entries = new Map<string, Entry>();
const LOADING: ClientSystemLoad = { phase: "loading" };

function entryOf(projectId: string): Entry {
  let entry = entries.get(projectId);
  if (!entry) {
    entry = { load: LOADING, pending: null, again: null, listeners: new Set() };
    entries.set(projectId, entry);
  }
  return entry;
}

function set(entry: Entry, load: ClientSystemLoad) {
  entry.load = load;
  for (const listener of entry.listeners) listener();
}

/** Reads "La charte" again; `quiet` keeps what is shown while it reads (after a validation). */
export function readClientSystem(call: Call, projectId: string, quiet = false): Promise<void> {
  const entry = entryOf(projectId);
  if (entry.pending) {
    entry.again ??= entry.pending.then(() => {
      entry.again = null;
      return readClientSystem(call, projectId, quiet);
    });
    return entry.again;
  }
  if (!quiet || entry.load.phase !== "ready") set(entry, LOADING);
  entry.pending = call("design.clientSystem", { projectId })
    .then(
      (read) => set(entry, { phase: "ready", read: read as ClientSystemRead }),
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
export function forgetClientSystems(): void {
  entries.clear();
}

/** "La charte" of the open project, read once on first use; `reload` reads it again. */
export function useClientSystem(): {
  load: ClientSystemLoad;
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
      void readClientSystem(host.call, host.projectId);
    }
  }, [host]);
  const reload = useCallback(
    (quiet = false) =>
      host.projectId ? readClientSystem(host.call, host.projectId, quiet) : Promise.resolve(),
    [host],
  );
  return { load, reload };
}
