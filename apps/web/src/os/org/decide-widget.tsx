import { useShell, WidgetCount } from "@koklo/shell";
import { Icon, Skeleton } from "@koklo/ui";
import { useMessages } from "../../lib/i18n.tsx";
import { useOrgData } from "./org-data.tsx";
import { OrgError } from "./org-error.tsx";
import "./org-widgets.css";

/**
 * The "decide" card of the organization's desktop (FinOrg): what waits for the person's say, across the organization's projects, each
 * line opening the place where it is decided. Empty, it says so.
 */
export default function DecideWidget() {
  const m = useMessages();
  const { openApp } = useShell();
  const { decisions, failures } = useOrgData();
  // A failed query is not "nothing to decide": the card says it could not look, and offers to try again.
  if (failures?.decisions)
    return <OrgError message="web.org.error.decide" retry={failures.decisions.retry} />;
  if (!decisions) return <Skeleton width="60%" />;
  return (
    <div className="org-widget">
      <WidgetCount>{decisions.length}</WidgetCount>
      {decisions.length === 0 ? (
        <p className="org-empty">{m["web.org.decide.empty"]()}</p>
      ) : (
        <ul className="org-list org-list--decide">
          {decisions.map((decision) => (
            <li key={decision.id}>
              <button
                type="button"
                className="org-row"
                onClick={() => openApp(decision.app, decision.path)}
              >
                <Icon name={decision.icon} size={22} className="org-row__icon" />
                <span className="org-row__text">
                  <span className="org-row__title">{decision.title}</span>
                  <span className="org-row__detail">{decision.detail}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
