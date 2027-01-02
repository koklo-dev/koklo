import type { ServerEvent, SyncStatus } from "@koklo/contract";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { orpc } from "./api.ts";
import { connection } from "./connection.ts";
import { framingKey } from "./framing-key.ts";
import { ideaSectionsKey } from "./idea-sections.ts";
import { sharedReadsKey, staleSince } from "./shared-reads.ts";

/**
 * A single SSE stream per tab for the open project. Each event updates the TanStack Query cache: all
 * the windows that show this data refresh together. `EventSource` reconnects by itself and sends
 * `Last-Event-ID`: the server replays what was missed.
 *
 * KO-028: a dropped stream makes the connection check the API; a stream the browser gave up on (the server
 * answered with an error page while it was down) is opened again once the connection is back, and everything shown
 * is reloaded.
 */
/**
 * How long the screen waits for the end of a burst of changes before it reads again (KO-509): Koklo writing a
 * Functional spec or `Accepter les N` sends one `entity.changed` per feature, and each read would otherwise start again,
 * cancelling the one in flight, a dozen requests in a few milliseconds that count against the person's rate limit.
 */
export const FRAMING_SETTLE = 150;

/**
 * The shortest time between two reads of what the windows show while changes keep coming (KO-1280): a person accepting
 * proposals one after another, or Koklo writing, makes the windows read again at most once a second, with every change
 * of that second in one read.
 */
export const REFRESH_EVERY = 1000;

/** What a burst of events asks to read again, gathered until it settles (KO-1280). */
interface Pending {
  /** Every shared read: a deliverable frozen or set aside (`framing.changed`). */
  all: boolean;
  /** The shared reads of these modules only: a module's own event (`tickets.changed` reads `tickets`). */
  readonly modules: Set<string>;
  /** The spec changed: the kinds whose lists read again, and every shared read marked stale. */
  readonly kinds: Set<string>;
  /** Whether the windows are told to read again (`onChanged`). */
  tell: boolean;
  /** The project's badge reads again: a version submitted to the client (KO-506) or followed. */
  badge: boolean;
  /** When the last change of the burst was heard of: a read started since holds it already. */
  latest: number;
}

const nothingPending = (): Pending => ({
  all: false,
  modules: new Set(),
  kinds: new Set(),
  tell: false,
  badge: false,
  latest: Number.NEGATIVE_INFINITY,
});

/**
 * The modules that require each module, from their manifests' `requires` (KO-1061): `tickets` → `["acceptance"]`.
 * Transitive, so a module requiring one that requires the emitter reads again too.
 */
export function dependentsOf(
  modules: readonly { readonly id: string; readonly requires?: readonly string[] }[],
): ReadonlyMap<string, readonly string[]> {
  const direct = new Map<string, Set<string>>();
  for (const module of modules) {
    for (const required of module.requires ?? []) {
      const set = direct.get(required) ?? new Set<string>();
      set.add(module.id);
      direct.set(required, set);
    }
  }
  const result = new Map<string, readonly string[]>();
  for (const id of direct.keys()) {
    const seen = new Set<string>();
    const stack = [...(direct.get(id) ?? [])];
    while (stack.length > 0) {
      const next = stack.pop() as string;
      if (seen.has(next) || next === id) continue;
      seen.add(next);
      stack.push(...(direct.get(next) ?? []));
    }
    result.set(id, [...seen].sort());
  }
  return result;
}

/**
 * Follows the open project's events; gives the function a window's own change calls (`ModuleHost.changed`), which joins
 * the burst of events that change starts, so the desktop and the windows read again once for both (KO-1280). `badge`:
 * the change moves the project's badge too (a version followed), which `projects.list` gives.
 */
export function useProjectEvents(
  projectId: string | undefined,
  /** A new notification for the person signed in (KO-011). */
  onNotification?: (notificationId: string) => void,
  /**
   * The windows read again, once a burst has settled: someone froze, reopened, set aside or brought back a deliverable
   * (KO-407), or a module emitted an event about the project (KO-007's notice, without its payload: a local agent
   * reported a drawing's step, KO-804). Their reads go through the shared cache (KO-1280): only what the events made
   * stale is fetched, once for all the windows.
   */
  onChanged?: () => void,
  /**
   * The modules that require each module (`requires` of their manifests, `dependentsOf`): a module's event reads their
   * shared reads too, since what they show comes from it (KO-1061: the Acceptance's overview says whether the version
   * is built from the Tickets).
   */
  dependents?: ReadonlyMap<string, readonly string[]>,
): (change?: { readonly badge?: boolean }) => void {
  const queryClient = useQueryClient();
  const requiring = useRef(dependents);
  requiring.current = dependents;
  const notified = useRef(onNotification);
  notified.current = onNotification;
  const changed = useRef(onChanged);
  changed.current = onChanged;
  const [opening, setOpening] = useState(0);
  // Without a stream, a change made here is read again at once.
  const queue = useRef<(badge: boolean) => void>((badge) => {
    void queryClient.invalidateQueries({ queryKey: sharedReadsKey() });
    if (badge) void queryClient.invalidateQueries({ queryKey: orpc.projects.list.key() });
    changed.current?.();
  });
  useEffect(
    () =>
      connection.onRestored(() => {
        // Everything shown is read again once: the queries, and the windows through the shared reads (KO-1280).
        void queryClient.invalidateQueries();
        changed.current?.();
        setOpening((count) => count + 1);
      }),
    [queryClient],
  );
  useEffect(() => {
    if (!projectId) return;
    void opening;
    const source = new EventSource(`/events?projects=${projectId}`);
    source.addEventListener("open", () => connection.reached());
    source.addEventListener("error", () => {
      if (source.readyState === EventSource.CLOSED) connection.failed();
      else connection.check();
    });
    const parse = (event: MessageEvent<string>) => JSON.parse(event.data) as ServerEvent;
    let pending = nothingPending();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settledAt = Number.NEGATIVE_INFINITY;
    // Each key is invalidated once a burst, whatever the number of events in it.
    const settle = () => {
      settledAt = Date.now();
      const burst = pending;
      pending = nothingPending();
      // A shared read started after the burst's last change holds it already (the window that made it read at once).
      const predicate = staleSince(burst.latest);
      if (burst.kinds.size > 0 && !burst.all) {
        // The spec changed: every shared read is stale, read again when next asked; the Framing tile's line now.
        void queryClient.invalidateQueries({
          queryKey: sharedReadsKey(),
          predicate,
          refetchType: "none",
        });
        void queryClient.invalidateQueries({ queryKey: framingKey(projectId), predicate });
      }
      if (burst.badge) void queryClient.invalidateQueries({ queryKey: orpc.projects.list.key() });
      if (burst.all) void queryClient.invalidateQueries({ queryKey: sharedReadsKey(), predicate });
      else
        for (const module of burst.modules)
          void queryClient.invalidateQueries({ queryKey: sharedReadsKey(module), predicate });
      for (const kind of burst.kinds)
        void queryClient.invalidateQueries({
          queryKey: orpc.functional.listEntities.queryKey({ input: { projectId, kind } }),
        });
      if (burst.tell) changed.current?.();
    };
    const later = (add: (burst: Pending) => void) => {
      add(pending);
      pending.latest = Date.now();
      clearTimeout(timer);
      timer = setTimeout(settle, Math.max(FRAMING_SETTLE, settledAt + REFRESH_EVERY - Date.now()));
    };

    source.addEventListener("entity.changed", (raw) => {
      const event = parse(raw as MessageEvent<string>);
      if (event.type !== "entity.changed") return;
      // A published idea gives the client side its pages: the Idea's left bar reads them again.
      if (event.kind === "idea-version") {
        void queryClient.invalidateQueries({ queryKey: ideaSectionsKey(projectId) });
      }
      // A new element puts its deliverable "in progress" on the Framing tile.
      later((burst) => burst.kinds.add(event.kind));
    });
    source.addEventListener("sync.status", (raw) => {
      const event = parse(raw as MessageEvent<string>);
      if (event.type !== "sync.status") return;
      const key = orpc.sync.status.queryKey({ input: { projectId } });
      const before = queryClient.getQueryData<SyncStatus>(key);
      queryClient.setQueryData<SyncStatus>(key, (current) =>
        current ? { ...current, ...stripType(event) } : current,
      );
      if (before?.conflicts !== event.conflicts) {
        void queryClient.invalidateQueries({
          queryKey: orpc.conflicts.list.queryKey({ input: { projectId } }),
        });
      }
      // The "Not on GitHub yet" badges change when a commit goes out: reload the open lists.
      if (event.pending === 0)
        void queryClient.invalidateQueries({ queryKey: orpc.functional.listEntities.key() });
    });
    source.addEventListener("conflict.created", () => {
      void queryClient.invalidateQueries({
        queryKey: orpc.conflicts.list.queryKey({ input: { projectId } }),
      });
      void queryClient.invalidateQueries({ queryKey: orpc.functional.listEntities.key() });
    });
    source.addEventListener("framing.changed", () => {
      later((burst) => {
        burst.all = true;
        burst.tell = true;
        burst.badge = true;
      });
    });
    source.addEventListener("notification.created", (raw) => {
      const event = parse(raw as MessageEvent<string>);
      if (event.type !== "notification.created") return;
      void queryClient.invalidateQueries({ queryKey: orpc.notifications.key() });
      notified.current?.(event.notificationId);
    });
    // Only the emitting module's reads are fetched again (`tickets.changed`: the Tickets app's, KO-1280).
    source.addEventListener("module.event", (raw) => {
      const event = parse(raw as MessageEvent<string>);
      if (event.type !== "module.event") return;
      later((burst) => {
        // A server older than KO-1280 sends no `module`: the event's name starts with it.
        const module = event.module || event.name.slice(0, event.name.indexOf("."));
        burst.modules.add(module);
        for (const dependent of requiring.current?.get(module) ?? []) burst.modules.add(dependent);
        burst.tell = true;
      });
    });
    source.addEventListener("reset", () => {
      void queryClient.invalidateQueries();
      changed.current?.();
    });
    const immediate = queue.current;
    // A change made in a window here joins the burst its own events start (KO-1280): one read for both.
    queue.current = (badge) =>
      later((burst) => {
        burst.all = true;
        burst.tell = true;
        if (badge) burst.badge = true;
      });
    return () => {
      clearTimeout(timer);
      source.close();
      queue.current = immediate;
    };
  }, [projectId, queryClient, opening]);
  return useCallback(
    (change?: { readonly badge?: boolean }) => queue.current(change?.badge === true),
    [],
  );
}

function stripType(event: Extract<ServerEvent, { type: "sync.status" }>): Omit<SyncStatus, "repo"> {
  const { type: _t, projectId: _p, ...rest } = event;
  return rest;
}
