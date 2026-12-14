import type { SyncStatus } from "@koklo/contract";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { orpc } from "../lib/api.ts";
import { useMessages, type WebMessages } from "../lib/i18n.tsx";

type View = {
  tone: "quiet" | "busy" | "ok" | "warn" | "error";
  label: string;
  action?: "retry" | "conflicts";
};

/** Les six états de la synchronisation, décrits dans le rapport (section « L'état visible à l'écran »). */
export function describeSync(status: SyncStatus, now: number, m: WebMessages): View {
  if (status.conflicts > 0) {
    return {
      tone: "warn",
      label: m["web.sync.conflicts"]({ count: status.conflicts }),
      action: "conflicts",
    };
  }
  if (status.status === "blocked") {
    return {
      tone: "error",
      label: m["web.sync.blocked"]({ reason: status.lastError ?? m["web.sync.accessRefused"]() }),
      action: "retry",
    };
  }
  if (status.status === "retrying") {
    const seconds = status.retryAt
      ? Math.max(0, Math.round((Date.parse(status.retryAt) - now) / 1000))
      : 0;
    return {
      tone: "warn",
      label: m["web.sync.retrying"]({ seconds }),
      action: "retry",
    };
  }
  if (status.status === "syncing") return { tone: "busy", label: m["web.sync.syncing"]() };
  if (status.pending > 0) return { tone: "quiet", label: m["web.sync.saved"]() };
  return {
    tone: "ok",
    label: status.committedSha
      ? m["web.sync.upToDateAt"]({ sha: status.committedSha.slice(0, 7) })
      : m["web.sync.upToDate"](),
  };
}

export function SyncIndicator({
  projectId,
  onOpenConflicts,
}: {
  projectId: string;
  onOpenConflicts: () => void;
}) {
  const m = useMessages();
  const { data } = useQuery(orpc.sync.status.queryOptions({ input: { projectId } }));
  const retry = useMutation(orpc.sync.retry.mutationOptions());
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (data?.status !== "retrying") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [data?.status]);
  if (!data) return null;
  const view = describeSync(data, now, m);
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
          {m["web.common.retry"]()}
        </button>
      )}
      {view.action === "conflicts" && (
        <button type="button" className="link" onClick={onOpenConflicts}>
          {m["web.sync.show"]()}
        </button>
      )}
    </div>
  );
}
