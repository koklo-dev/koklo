import type { ServerEvent, SyncStatus } from "@koklo/contract";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { orpc } from "./api.ts";
import { connection } from "./connection.ts";
import { framingKey } from "./framing-key.ts";
import { ideaSectionsKey } from "./idea-sections.ts";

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
 * How long the Framing overview waits for the end of a burst of changes before it reads again (KO-509): Koklo writing
 * a Functional spec or `Accepter les N` sends one `entity.changed` per feature, and each read would otherwise start
 * again, cancelling the one in flight, a dozen requests in a few milliseconds that count against the person's rate
 * limit.
 */
export const FRAMING_SETTLE = 150;

export function useProjectEvents(
  projectId: string | undefined,
  /** A new notification for the person signed in (KO-011). */
  onNotification?: (notificationId: string) => void,
  /** Someone froze, reopened, set aside or brought back a deliverable (KO-407). */
  onFraming?: () => void,
  /**
   * A module emitted an event about the project (KO-007's notice, without its payload), once a burst has settled: a
   * local agent reported a drawing's step (KO-804), a mockup was pushed.
   */
  onModuleEvent?: () => void,
): void {
  const queryClient = useQueryClient();
  const notified = useRef(onNotification);
  notified.current = onNotification;
  const framed = useRef(onFraming);
  framed.current = onFraming;
  const moduleEvent = useRef(onModuleEvent);
  moduleEvent.current = onModuleEvent;
  const [opening, setOpening] = useState(0);
  useEffect(
    () =>
      connection.onRestored(() => {
        void queryClient.invalidateQueries();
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
    let framingTimer: ReturnType<typeof setTimeout> | undefined;
    let moduleTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshFraming = () => {
      clearTimeout(framingTimer);
      framingTimer = setTimeout(
        () => void queryClient.invalidateQueries({ queryKey: framingKey(projectId) }),
        FRAMING_SETTLE,
      );
    };

    source.addEventListener("entity.changed", (raw) => {
      const event = parse(raw as MessageEvent<string>);
      if (event.type !== "entity.changed") return;
      // A published idea gives the client side its pages: the Idea's left bar reads them again.
      if (event.kind === "idea-version") {
        void queryClient.invalidateQueries({ queryKey: ideaSectionsKey(projectId) });
      }
      // A new element puts its deliverable "in progress" on the Framing tile.
      refreshFraming();
      void queryClient.invalidateQueries({
        queryKey: orpc.functional.listEntities.queryKey({ input: { projectId, kind: event.kind } }),
      });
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
      refreshFraming();
      // A version submitted to the client (KO-506) changes the project's badge.
      void queryClient.invalidateQueries({ queryKey: orpc.projects.list.key() });
      framed.current?.();
    });
    source.addEventListener("notification.created", (raw) => {
      const event = parse(raw as MessageEvent<string>);
      if (event.type !== "notification.created") return;
      void queryClient.invalidateQueries({ queryKey: orpc.notifications.key() });
      notified.current?.(event.notificationId);
    });
    source.addEventListener("module.event", () => {
      clearTimeout(moduleTimer);
      moduleTimer = setTimeout(() => moduleEvent.current?.(), FRAMING_SETTLE);
    });
    source.addEventListener("reset", () => void queryClient.invalidateQueries());
    return () => {
      clearTimeout(framingTimer);
      clearTimeout(moduleTimer);
      source.close();
    };
  }, [projectId, queryClient, opening]);
}

function stripType(event: Extract<ServerEvent, { type: "sync.status" }>): Omit<SyncStatus, "repo"> {
  const { type: _t, projectId: _p, ...rest } = event;
  return rest;
}
