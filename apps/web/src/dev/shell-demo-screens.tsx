import type { WidgetProps } from "@koklo/shell";
import { EmptyState } from "@koklo/ui";
import { useMessages } from "../lib/i18n.tsx";

/** Stand-ins for module screens and widgets on /dev/shell, after the boards FinBureau* (development only). */
export function DemoScreen() {
  const m = useMessages();
  return (
    <div className="dev-shell__screen">
      <EmptyState title={m["web.devShell.screen.empty"]()} />
    </div>
  );
}

export function ProgressWidget() {
  const m = useMessages();
  return (
    <div className="dev-shell__progress">
      <strong className="dev-shell__big">{m["web.devShell.widget.progressValue"]()}</strong>
      <p className="dev-shell__lead">{m["web.devShell.widget.progressLead"]()}</p>
    </div>
  );
}

export function DecideWidget({ emptyState }: WidgetProps) {
  return <p className="dev-shell__lead">{emptyState.message}</p>;
}

export function ClientWidget() {
  const m = useMessages();
  return <p className="dev-shell__lead">{m["web.devShell.widget.clientText"]()}</p>;
}
