import type { ShellMessages } from "../i18n.ts";
import type { ShellSyncStatus } from "../types.ts";

/** How the sync state looks in the top bar: its tone (the dot's color), its sentence and the action it offers. */
export interface SyncView {
  readonly tone: "quiet" | "busy" | "ok" | "warn" | "error";
  readonly label: string;
  readonly action?: "retry" | "conflicts";
}

/**
 * The six states of a project's sync with git, most urgent first: conflicts to settle, blocked, waiting to retry,
 * syncing, saved in Koklo but not committed yet, up to date (with the last commit's short sha).
 */
export function describeSync(status: ShellSyncStatus, now: number, m: ShellMessages): SyncView {
  if (status.conflicts > 0) {
    return {
      tone: "warn",
      label: m["shell.sync.conflicts"]({ count: status.conflicts }),
      action: "conflicts",
    };
  }
  if (status.status === "blocked") {
    return {
      tone: "error",
      label: m["shell.sync.blocked"]({
        reason: status.lastError ?? m["shell.sync.accessRefused"](),
      }),
      action: "retry",
    };
  }
  if (status.status === "retrying") {
    const seconds = status.retryAt
      ? Math.max(0, Math.round((Date.parse(status.retryAt) - now) / 1000))
      : 0;
    return { tone: "warn", label: m["shell.sync.retrying"]({ seconds }), action: "retry" };
  }
  if (status.status === "syncing") return { tone: "busy", label: m["shell.sync.syncing"]() };
  if (status.pending > 0) return { tone: "quiet", label: m["shell.sync.saved"]() };
  return {
    tone: "ok",
    label: status.committedSha
      ? m["shell.sync.upToDateAt"]({ sha: status.committedSha.slice(0, 7) })
      : m["shell.sync.upToDate"](),
  };
}
