import { cx } from "@koklo/ui";
import { useEffect, useState } from "react";
import { useShellInternals } from "../shell-context.tsx";
import { describeSync } from "../state/sync-view.ts";
import type { ShellSync } from "../types.ts";

/**
 * The open project's sync with git, at the start of the top bar's end island (KO-019): a dot and a sentence, the last
 * commit as a link once up to date, "Retry" after a failure and "Show" when conflicts wait, which opens the app that
 * settles them. Said politely to screen readers when it changes.
 */
export function SyncIndicator({ sync }: { sync: ShellSync }) {
  const { m, openApp } = useShellInternals();
  const { status } = sync;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (status?.status !== "retrying") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [status?.status]);
  if (!status) return null;
  const view = describeSync(status, now, m);
  const commitUrl = view.tone === "ok" ? status.commitUrl : undefined;
  return (
    <div
      className={cx("ko-shell-sync", `ko-shell-sync--${view.tone}`)}
      role="status"
      aria-live="polite"
    >
      <span className="ko-shell-sync__dot" aria-hidden="true" />
      {commitUrl ? (
        <a className="ko-shell-sync__label" href={commitUrl} target="_blank" rel="noreferrer">
          {view.label}
        </a>
      ) : (
        <span className="ko-shell-sync__label">{view.label}</span>
      )}
      {view.action === "retry" ? (
        <button type="button" className="ko-shell-sync__action" onClick={sync.onRetry}>
          {m["shell.sync.retry"]()}
        </button>
      ) : null}
      {view.action === "conflicts" ? (
        <button
          type="button"
          className="ko-shell-sync__action"
          onClick={() => openApp(sync.conflictsApp)}
        >
          {m["shell.sync.show"]()}
        </button>
      ) : null}
    </div>
  );
}
