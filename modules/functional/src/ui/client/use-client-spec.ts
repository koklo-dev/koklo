import { useModuleHost } from "@koklo/shell";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { ClientGroupState } from "../../domain/client.ts";

/** What `functional.clientSpec` gives (KO-507). */
export interface ClientSpec {
  readonly version: string | null;
  readonly state: string | null;
  readonly submitted: { readonly at: string; readonly by: string | null } | null;
  readonly canValidate: boolean;
  /** She may ask for a change (KO-508). */
  readonly canRequest: boolean;
  /** Every group is validated and she may sign the version (KO-605). */
  readonly canSign: boolean;
  /** Once the version is signed: when, and who (KO-605). */
  readonly signature: { readonly at: string; readonly by: string | null } | null;
  /** What the next version holds, for the signing dialog; null when nothing is planned there. */
  readonly next: { readonly version: string; readonly items: readonly string[] } | null;
  readonly agency: { readonly name: string; readonly elide: "yes" | "no" };
  readonly groups: readonly ClientGroup[];
  /** What changes in her version from the version before, once one before it is signed (KO-608); null otherwise. */
  readonly whatChanges?: WhatChanges | null;
}

/** A change of her version, as `Ce qui change` shows it (KO-608). */
export interface ChangeCard {
  readonly kind: "new" | "modified";
  readonly group: { readonly id: string; readonly title: string };
  /** Its place in the group, from 1. */
  readonly feature: number;
  readonly title: string;
  readonly text: string;
  readonly instead: string | null;
  readonly where: "requested" | "new_group" | "group";
  readonly requestedAt: string | null;
  readonly state: "to_validate" | "validated" | "change_requested";
  readonly fingerprint: string;
}

export interface WhatChanges {
  /** The version before hers is live. */
  readonly live: boolean;
  readonly total: number;
  readonly validated: number;
  readonly changes: readonly ChangeCard[];
}

/** A change she asked for on a group, and the team's answer (KO-508). */
export interface ClientChange {
  readonly id: string;
  readonly part: { readonly id: string; readonly title: string };
  /** The feature she asked from, by its title; null for the whole group. */
  readonly item: string | null;
  readonly text: string;
  readonly at: string;
  readonly author: string | null;
  readonly mine: boolean;
  readonly answer: {
    readonly text: string;
    readonly at: string;
    readonly by: string | null;
  } | null;
}

/** A feature of the group planned after her version (`Prévu plus tard`). */
export interface LaterFeature {
  readonly title: string;
  readonly summary: string;
  readonly when: "next" | "later";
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
  readonly changes: readonly ClientChange[];
  readonly later: readonly LaterFeature[];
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
  /**
   * The read asked for while another was under way: that one may have started before a write (a validation) and give
   * what was there before it, so one more read runs once it ends. Every ask made meanwhile shares it.
   */
  again: Promise<void> | null;
  readonly listeners: Set<() => void>;
}

const entries = new Map<string, Entry>();
const LOADING: ClientSpecLoad = { phase: "loading" };

function entryOf(projectId: string): Entry {
  let entry = entries.get(projectId);
  if (!entry) {
    entry = { load: LOADING, pending: null, again: null, listeners: new Set() };
    entries.set(projectId, entry);
  }
  return entry;
}

function set(entry: Entry, load: ClientSpecLoad) {
  entry.load = load;
  for (const listener of entry.listeners) listener();
}

/**
 * Reads the spec again; `quiet` keeps what is shown while it reads (after a validation). Asked while a read is under
 * way, it reads once more after that one, so what it gives is never older than the ask.
 */
export function readClientSpec(call: Call, projectId: string, quiet = false): Promise<void> {
  const entry = entryOf(projectId);
  if (entry.pending) {
    entry.again ??= entry.pending.then(() => {
      entry.again = null;
      return readClientSpec(call, projectId, quiet);
    });
    return entry.again;
  }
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

/** What was last read of a project's spec, as the window and its sidebar show it. */
export const clientSpecOf = (projectId: string): ClientSpecLoad => entryOf(projectId).load;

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
