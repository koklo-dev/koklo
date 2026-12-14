import { cx, Icon, useAnnounce } from "@koklo/ui";
import { useEffect, useRef } from "react";
import { useShellInternals } from "../shell-context.tsx";

/**
 * "Connexion perdue, nouvelle tentative…" while the API does not answer (KO-028, FinComposants). The host tries again
 * by itself; windows stay open, so what a person was typing is kept. Said through the shell's live region when the
 * connection goes and when it comes back.
 */
export function ConnectionBanner({ lost, overWindow }: { lost: boolean; overWindow: boolean }) {
  const { m } = useShellInternals();
  const announce = useAnnounce();
  const was = useRef(false);
  useEffect(() => {
    if (lost === was.current) return;
    was.current = lost;
    announce(
      lost
        ? `${m["shell.connection.lost"]()} ${m["shell.connection.kept"]()}`
        : m["shell.connection.back"](),
    );
  }, [lost, announce, m]);
  if (!lost) return null;
  return (
    <div
      className={cx(
        "ko-shell-banner",
        "ko-shell-banner--connection",
        overWindow && "is-over-window",
      )}
      data-connection="lost"
    >
      <span className="ko-shell-connection__tile">
        <Icon name="wifi_off" size={20} />
      </span>
      <span className="ko-shell-banner__text">
        <span className="ko-shell-banner__title">{m["shell.connection.lost"]()}</span>
        <span className="ko-shell-banner__detail">{m["shell.connection.kept"]()}</span>
      </span>
    </div>
  );
}
