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

/** The demo's people, as the boards draw them: names, not words to translate. */
const CLIENT_INITIALS = "ML";
const AGENTS_AT_WORK = [
  { ticket: "TK-110", who: "Moussa" },
  { ticket: "TK-112", who: "Karim" },
] as const;

/** "Cliente" on the desktop of `?versions=desk` (boards FinParBureauV2, FinParMenu): Marie follows along. */
export function FollowingClientWidget() {
  const m = useMessages();
  return (
    <div className="dev-shell__client">
      <span aria-hidden="true" className="dev-shell__avatar">
        {CLIENT_INITIALS}
      </span>
      <strong className="dev-shell__card-title">{m["web.devShell.widget.clientFollows"]()}</strong>
      <p className="dev-shell__small">{m["web.devShell.widget.clientVisit"]()}</p>
    </div>
  );
}

/** "Agents au travail" on the desktop of `?versions=desk`: two local agents, each on a ticket (KO-1207 fills it). */
export function AgentsWidget() {
  const m = useMessages();
  return (
    <div className="dev-shell__agents">
      <strong className="dev-shell__card-title">{m["web.devShell.widget.agentsTitle"]()}</strong>
      <p className="dev-shell__small">{m["web.devShell.widget.agentsText"]()}</p>
      <ul className="dev-shell__agent-list">
        {AGENTS_AT_WORK.map((agent) => (
          <li key={agent.ticket}>
            <strong>{agent.ticket}</strong> {"·"} {agent.who}
          </li>
        ))}
      </ul>
    </div>
  );
}
