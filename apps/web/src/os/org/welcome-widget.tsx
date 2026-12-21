import { useShell, WidgetCount } from "@koklo/shell";
import { Icon } from "@koklo/ui";
import { useMessages } from "../../lib/i18n.tsx";
import { useOrgData } from "./org-data.tsx";
import "./org-widgets.css";

interface Row {
  readonly id: string;
  readonly done: boolean;
  readonly title: string;
  readonly detail: string;
  readonly action?: { readonly label: string; run(): void };
}

/**
 * The welcome card of someone who has just joined and does not manage the organization (FinArriveeLea): what is done,
 * and the next small steps (the first project, her agent, her notifications). KO-303.
 */
export default function WelcomeWidget() {
  const m = useMessages();
  const { openApp } = useShell();
  const { organization, welcome } = useOrgData();
  if (!welcome) return null;
  const rows: Row[] = [
    {
      id: "arrival",
      done: true,
      title: m["web.org.welcome.arrived"]({ organization: organization.name }),
      detail: welcome.role,
    },
    welcome.project
      ? {
          id: "project",
          done: false,
          title: m["web.org.welcome.project"]({ project: welcome.project.name }),
          detail: m["web.org.welcome.projectDetail"](),
          action: { label: m["web.org.welcome.projectAction"](), run: welcome.project.open },
        }
      : {
          id: "project",
          done: false,
          title: m["web.org.welcome.noProject"](),
          detail: m["web.org.welcome.noProjectDetail"](),
        },
    {
      id: "agent",
      done: false,
      title: m["web.org.welcome.agent"](),
      detail: m["web.org.welcome.agentDetail"]({ role: welcome.role }),
      action: { label: m["web.org.welcome.agentAction"](), run: () => openApp("agents") },
    },
    {
      id: "notifications",
      done: false,
      title: m["web.org.welcome.notifications"](),
      detail: m["web.org.welcome.notificationsDetail"](),
      action: { label: m["web.org.welcome.notificationsAction"](), run: () => openApp("settings") },
    },
  ];
  const done = rows.filter((row) => row.done).length;
  return (
    <div className="org-widget">
      <WidgetCount>{m["web.org.start.count"]({ done, total: rows.length })}</WidgetCount>
      <ul className="org-list">
        {rows.map((row) => (
          <li key={row.id}>
            {row.action ? (
              <button type="button" className="org-row" onClick={row.action.run}>
                <RowBody row={row} />
              </button>
            ) : (
              <div className={row.done ? "org-row is-done" : "org-row"}>
                <RowBody row={row} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function RowBody({ row }: { row: Row }) {
  return (
    <>
      <Icon
        name={row.done ? "check_circle" : "radio_button_unchecked"}
        size={22}
        className="org-row__icon"
      />
      <span className="org-row__text">
        <span className="org-row__title">{row.title}</span>
        <span className="org-row__detail">{row.detail}</span>
      </span>
      {row.action ? <span className="org-row__action">{row.action.label}</span> : null}
    </>
  );
}
