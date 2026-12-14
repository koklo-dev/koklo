import type { WidgetProps } from "@koklo/shell";
import { EmptyState } from "@koklo/ui";
import { useId } from "react";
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

/** Idea's stand-in: a page to write the idea on, so the desktop can be tried with the keyboard alone (KO-025). */
export function IdeaScreen() {
  const m = useMessages();
  const id = useId();
  return (
    <div className="dev-shell__idea">
      <label htmlFor={id} className="dev-shell__idea-label">
        {m["web.devShell.idea.label"]()}
      </label>
      <textarea
        id={id}
        className="dev-shell__idea-text"
        rows={6}
        placeholder={m["web.devShell.idea.placeholder"]()}
      />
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
