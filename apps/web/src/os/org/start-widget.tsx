import { useShell, WidgetCount } from "@koklo/shell";
import { Icon } from "@koklo/ui";
import { providerName } from "../../account/ai-providers.ts";
import { useMessages } from "../../lib/i18n.tsx";
import { useOrgData } from "./org-data.tsx";
import "./org-widgets.css";

interface Step {
  readonly id: string;
  readonly done: boolean;
  readonly title: string;
  readonly detail: string;
  readonly action?: { readonly label: string; run(): void };
  /** A step with nothing to press is plain text (the organization exists, the key works). */
  readonly open?: () => void;
}

/**
 * The first-steps card (FinOrgPremierJour): what is left before the organization runs, while it has no project. It
 * gives way to the decisions card once the first project exists (KO-105).
 */
export default function StartWidget() {
  const m = useMessages();
  const { openApp } = useShell();
  const { organization, hasAiKey, usage, team } = useOrgData();
  const provider = usage?.keyProvider ? providerName(usage.keyProvider, m) : null;
  const alone = (team?.count ?? 1) <= 1;
  const steps: Step[] = [
    {
      id: "organization",
      done: true,
      title: m["web.org.start.orgDone"](),
      detail: organization.address,
    },
    hasAiKey
      ? {
          id: "ai",
          done: true,
          title: m["web.org.start.aiDone"](),
          detail: provider ? m["web.org.start.aiDoneDetail"]({ provider }) : "",
        }
      : {
          id: "ai",
          done: false,
          title: m["web.org.start.aiTodo"](),
          detail: m["web.org.start.aiTodoDetail"](),
          action: { label: m["web.org.start.aiTodoAction"](), run: () => openApp("settings") },
          open: () => openApp("settings"),
        },
    {
      id: "project",
      done: false,
      title: m["web.org.start.project"](),
      detail: m["web.org.start.projectDetail"](),
      action: { label: m["web.org.start.projectAction"](), run: () => openApp("projects") },
      open: () => openApp("projects"),
    },
    {
      id: "team",
      done: !alone,
      title: alone ? m["web.org.start.team"]() : m["web.org.start.teamDone"](),
      detail: m["web.org.start.teamDetail"](),
      ...(alone ? { open: () => openApp("team") } : {}),
    },
    {
      id: "agents",
      done: false,
      title: m["web.org.start.agents"](),
      detail: m["web.org.start.agentsDetail"](),
      open: () => openApp("agents"),
    },
  ];
  const done = steps.filter((step) => step.done).length;
  return (
    <div className="org-widget">
      <WidgetCount>{m["web.org.start.count"]({ done, total: steps.length })}</WidgetCount>
      <ul className="org-list">
        {steps.map((step) => (
          <li key={step.id}>
            <StepRow step={step} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function StepRow({ step }: { step: Step }) {
  const body = (
    <>
      <Icon
        name={step.done ? "check_circle" : "radio_button_unchecked"}
        size={22}
        className="org-row__icon"
      />
      <span className="org-row__text">
        <span className="org-row__title">{step.title}</span>
        <span className="org-row__detail">{step.detail}</span>
      </span>
      {step.action ? <span className="org-row__action">{step.action.label}</span> : null}
    </>
  );
  const className = step.done ? "org-row is-done" : "org-row";
  return step.open ? (
    <button type="button" className={className} onClick={step.action?.run ?? step.open}>
      {body}
    </button>
  ) : (
    <div className={className}>{body}</div>
  );
}
