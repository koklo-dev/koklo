import type { ServerEvent, SyncStatus } from "@koklo/contract";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { orpc } from "./api.ts";

/**
 * Un seul flux SSE par onglet pour le projet ouvert. Chaque événement met à jour le cache de TanStack Query : toutes
 * les fenêtres qui affichent ces données se rafraîchissent ensemble. `EventSource` se reconnecte seul et renvoie
 * `Last-Event-ID` : le serveur rejoue ce qui a été manqué.
 */
export function useProjectEvents(
  projectId: string | undefined,
  /** A new notification for the person signed in (KO-011). */
  onNotification?: (notificationId: string) => void,
): void {
  const queryClient = useQueryClient();
  const notified = useRef(onNotification);
  notified.current = onNotification;
  useEffect(() => {
    if (!projectId) return;
    const source = new EventSource(`/events?projects=${projectId}`);
    const parse = (event: MessageEvent<string>) => JSON.parse(event.data) as ServerEvent;

    source.addEventListener("entity.changed", (raw) => {
      const event = parse(raw as MessageEvent<string>);
      if (event.type !== "entity.changed") return;
      void queryClient.invalidateQueries({
        queryKey: orpc.spec.list.queryKey({ input: { projectId, kind: event.kind } }),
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
      // Les badges « Pas encore sur GitHub » changent quand un commit part : on relit les listes ouvertes.
      if (event.pending === 0)
        void queryClient.invalidateQueries({ queryKey: orpc.spec.list.key() });
    });
    source.addEventListener("conflict.created", () => {
      void queryClient.invalidateQueries({
        queryKey: orpc.conflicts.list.queryKey({ input: { projectId } }),
      });
      void queryClient.invalidateQueries({ queryKey: orpc.spec.list.key() });
    });
    source.addEventListener("notification.created", (raw) => {
      const event = parse(raw as MessageEvent<string>);
      if (event.type !== "notification.created") return;
      void queryClient.invalidateQueries({ queryKey: orpc.notifications.key() });
      notified.current?.(event.notificationId);
    });
    source.addEventListener("reset", () => void queryClient.invalidateQueries());
    return () => source.close();
  }, [projectId, queryClient]);
}

function stripType(event: Extract<ServerEvent, { type: "sync.status" }>): Omit<SyncStatus, "repo"> {
  const { type: _t, projectId: _p, ...rest } = event;
  return rest;
}
