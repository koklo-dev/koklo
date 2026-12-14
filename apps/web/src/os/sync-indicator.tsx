import type { SyncStatus } from "@koklo/contract";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { orpc } from "../lib/api.ts";

type View = {
  tone: "quiet" | "busy" | "ok" | "warn" | "error";
  label: string;
  action?: "retry" | "conflicts";
};

/** Les six états de la synchronisation, décrits dans le rapport (section « L'état visible à l'écran »). */
export function describeSync(status: SyncStatus, now: number): View {
  if (status.conflicts > 0) {
    return {
      tone: "warn",
      label: `${status.conflicts} conflit${status.conflicts > 1 ? "s" : ""} à résoudre`,
      action: "conflicts",
    };
  }
  if (status.status === "blocked") {
    return {
      tone: "error",
      label: `Synchronisation bloquée : ${status.lastError ?? "GitHub refuse l'accès"}`,
      action: "retry",
    };
  }
  if (status.status === "retrying") {
    const seconds = status.retryAt
      ? Math.max(0, Math.round((Date.parse(status.retryAt) - now) / 1000))
      : 0;
    return {
      tone: "warn",
      label: `En attente de GitHub, nouvel essai dans ${seconds} s`,
      action: "retry",
    };
  }
  if (status.status === "syncing") return { tone: "busy", label: "Synchronisation avec GitHub…" };
  if (status.pending > 0) return { tone: "quiet", label: "Enregistré" };
  return {
    tone: "ok",
    label: status.committedSha ? `À jour · ${status.committedSha.slice(0, 7)}` : "À jour",
  };
}

export function SyncIndicator({
  projectId,
  onOpenConflicts,
}: {
  projectId: string;
  onOpenConflicts: () => void;
}) {
  const { data } = useQuery(orpc.sync.status.queryOptions({ input: { projectId } }));
  const retry = useMutation(orpc.sync.retry.mutationOptions());
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (data?.status !== "retrying") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [data?.status]);
  if (!data) return null;
  const view = describeSync(data, now);
  const commitUrl =
    view.tone === "ok" && data.committedSha
      ? `https://github.com/${data.repo.owner}/${data.repo.name}/commit/${data.committedSha}`
      : undefined;
  return (
    <div className={`sync sync-${view.tone}`} role="status" aria-live="polite">
      <span className="sync-dot" aria-hidden="true" />
      {commitUrl ? (
        <a href={commitUrl} target="_blank" rel="noreferrer">
          {view.label}
        </a>
      ) : (
        <span>{view.label}</span>
      )}
      {view.action === "retry" && (
        <button type="button" className="link" onClick={() => retry.mutate({ projectId })}>
          Réessayer
        </button>
      )}
      {view.action === "conflicts" && (
        <button type="button" className="link" onClick={onOpenConflicts}>
          Voir
        </button>
      )}
    </div>
  );
}
