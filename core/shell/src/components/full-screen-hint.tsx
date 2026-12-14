import { Button, Icon } from "@koklo/ui";
import { useShellInternals } from "../shell-context.tsx";

/** The first time a person goes full screen, the edges show a handle and a line says how to find the bars again. */
export function FullScreenHint({ onDismiss }: { onDismiss(): void }) {
  const { m } = useShellInternals();
  return (
    <>
      <span aria-hidden="true" className="ko-shell-handle ko-shell-handle--top" />
      <span aria-hidden="true" className="ko-shell-handle ko-shell-handle--start" />
      <span aria-hidden="true" className="ko-shell-handle ko-shell-handle--bottom" />
      <div className="ko-shell-hint">
        <div role="status" className="ko-shell-hint__pill">
          <Icon name="mouse" size={20} className="ko-shell-hint__icon" />
          <span>{m["shell.fullScreen.hint"]()}</span>
          <Button variant="primary" size="sm" className="ko-shell-hint__ok" onClick={onDismiss}>
            {m["shell.fullScreen.gotIt"]()}
          </Button>
        </div>
      </div>
    </>
  );
}

/**
 * In full screen, while the dock is away, a round Koklo button stays in the corner (FinPleinEcran): Koklo is one click
 * or ⌘J away.
 */
export function KokloBubble({ onOpen }: { onOpen(): void }) {
  const { m } = useShellInternals();
  return (
    <button
      type="button"
      className="ko-shell-koklo-bubble"
      aria-label={m["shell.koklo.write"]()}
      title={m["shell.koklo.write"]()}
      aria-keyshortcuts="Meta+J Control+J"
      onClick={onOpen}
    >
      <span aria-hidden="true">{m["shell.brand.mark"]()}</span>
    </button>
  );
}
