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
          <Icon name="mouse" size={20} />
          <span>{m["shell.fullScreen.hint"]()}</span>
          <Button variant="primary" size="sm" onClick={onDismiss}>
            {m["shell.fullScreen.gotIt"]()}
          </Button>
        </div>
      </div>
    </>
  );
}
