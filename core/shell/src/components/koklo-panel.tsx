import { IconButton } from "@koklo/ui";
import type { ReactNode } from "react";
import { useShellInternals } from "../shell-context.tsx";
import { KokloTile } from "./module-tile.tsx";

/** Koklo's panel, opened from the dock. Its conversation arrives with the agent; until then it says so. */
export function KokloPanel({ children, onClose }: { children: ReactNode; onClose(): void }) {
  const { m } = useShellInternals();
  return (
    <aside
      aria-label={m["shell.dock.koklo"]()}
      className="ko-shell-panel ko-shell-koklo"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className="ko-shell-koklo__head">
        <KokloTile size={32} letter={m["shell.brand.mark"]()} />
        <span className="ko-shell-koklo__name">{m["shell.dock.koklo"]()}</span>
        <IconButton icon="close" label={m["shell.koklo.close"]()} onClick={onClose} />
      </div>
      <div className="ko-shell-koklo__body">
        {children ?? <p className="ko-shell-koklo__soon">{m["shell.koklo.soon"]()}</p>}
      </div>
    </aside>
  );
}
