import { bindMessages } from "@koklo/kit";
import {
  type AppWindowProps,
  readOf,
  useModuleHost,
  useShell,
  WindowBreadcrumb,
  WindowSidebarSection,
} from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ticketsMessages } from "../../messages.ts";
import type { OverviewRead } from "../../operations/overview.ts";
import { AgentsPage } from "./agents.tsx";
import { BreakdownPage } from "./breakdown.tsx";
import { ComparePage } from "./compare.tsx";
import { SprintPage } from "./sprint.tsx";
import { SprintsPage } from "./sprints.tsx";
import { ALERT, CENTER, LEAD, NOTICE_TITLE, PAGE } from "./styles.ts";
import { TicketPage } from "./ticket.tsx";

type Messages = ReturnType<typeof bindMessages<typeof ticketsMessages>>;

/** The Versions app, where a version is signed (KO-605). */
const VERSIONS_APP = "versions";

/**
 * The window's pages: its sprints (KO-903), one sprint's board (KO-904), the breakdown (KO-902), or `/`, which picks
 * the sprints or the breakdown.
 */
export const SPRINTS_ROUTE = "/sprints";
/** The team's agents and who builds without one (KO-910, board FinTicketsAgents). */
export const AGENTS_ROUTE = "/agents";
export const BREAKDOWN_ROUTE = "/breakdown";
export const sprintRoute = (number: number) => `/sprint/${number}`;
export const ticketRoute = (key: string) => `/ticket/${key}`;
export const compareRoute = (key: string) => `/ticket/${key}/compare`;
type Page =
  | "sprints"
  | "breakdown"
  | "agents"
  | { readonly sprint: number }
  | { readonly ticket: string; readonly sprint?: undefined; readonly compare?: boolean };

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "read"; readonly data: OverviewRead };

/**
 * `tickets.overview` for the version the desktop follows, shared with the other windows reading it after a change
 * (KO-1280) and read again when something changed; what was read stays when a later read fails.
 */
function useOverview() {
  const host = useModuleHost();
  const { projectId, onChanged, errorOf, version } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<OverviewRead>("tickets.overview", {
      projectId,
      ...(version ? { versionId: version } : {}),
    }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      (error: unknown) => {
        if (mine !== latest.current) return;
        const forbidden = errorOf(error)?.key === "kit.error.forbidden";
        setState((before) =>
          before.kind === "read" ? before : { kind: forbidden ? "forbidden" : "failed" },
        );
      },
    );
  }, [read, errorOf, projectId, version]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}

/** The page shown: the one asked, else the sprints once the version has tickets, else the breakdown. */
export function pageOf(path: string, data: OverviewRead): Page {
  const asked = path.split("?")[0] ?? "";
  if (asked === SPRINTS_ROUTE) return "sprints";
  if (asked === AGENTS_ROUTE && data.version) return "agents";
  const sprint = /^\/sprint\/(\d{1,4})$/.exec(asked)?.[1];
  if (sprint && Number(sprint) > 0) return { sprint: Number(sprint) };
  const ticket = /^\/ticket\/(?:tk-)?(\d{1,9})(\/compare)?$/i.exec(asked);
  if (ticket?.[1]) {
    const key = `TK-${Number(ticket[1])}`;
    return ticket[2] ? { ticket: key, compare: true } : { ticket: key };
  }
  if (asked === BREAKDOWN_ROUTE) return "breakdown";
  return data.brokenDown ? "sprints" : "breakdown";
}

/**
 * The sidebar (boards FinTickets, FinTicketsDecoupage): the version's number, then "Sprints" with their count and one
 * line per sprint with its tickets done out of all, then `Équipe` › `Agents` with those at work; before the version is
 * broken down, only `Découpage proposé` with the tickets Koklo proposed. A sprint's line opens its board (KO-904);
 * `Agents` opens the team's agents in this window (KO-910).
 */
function TicketsSidebar({
  data,
  page,
  sprintShown,
  onNavigate,
  m,
}: {
  data: OverviewRead;
  page: Page;
  /** The sprint of the page shown: a sprint's board, or the sprint of the ticket shown. */
  sprintShown: number | null;
  onNavigate(path: string): void;
  m: Messages;
}) {
  const version = data.version;
  if (!version) return null;
  const label = m["tickets.sidebar.version"]({ version: version.number });
  if (!data.brokenDown) {
    return (
      <WindowSidebarSection
        label={label}
        entries={[
          {
            id: "breakdown",
            label: m["tickets.sidebar.breakdown"](),
            icon: "call_split",
            ...(data.proposed === null ? {} : { count: data.proposed }),
            current: page === "breakdown",
            onSelect: () => onNavigate(BREAKDOWN_ROUTE),
          },
        ]}
      />
    );
  }
  return (
    <>
      <WindowSidebarSection
        label={label}
        entries={[
          {
            id: "sprints",
            label: m["tickets.sidebar.sprints"](),
            icon: "view_column",
            count: data.sprints.length,
            current: page === "sprints",
            onSelect: () => onNavigate(SPRINTS_ROUTE),
            children: data.sprints.map((sprint) => ({
              id: `sprint-${sprint.number}`,
              label: m["tickets.sidebar.sprint"]({ number: sprint.number }),
              count: m["tickets.sidebar.sprintCount"]({ done: sprint.done, total: sprint.total }),
              current: sprintShown === sprint.number,
              onSelect: () => onNavigate(sprintRoute(sprint.number)),
            })),
          },
        ]}
      />
      <WindowSidebarSection
        label={m["tickets.sidebar.team"]()}
        entries={[
          {
            id: "agents",
            label: m["tickets.sidebar.agents"](),
            icon: "smart_toy",
            count: m["tickets.sidebar.working"]({ count: data.agents.working }),
            current: page === "agents",
            onSelect: () => onNavigate(AGENTS_ROUTE),
          },
        ]}
      />
    </>
  );
}

/** A page with nothing to show yet, or that could not be read: what it waits for and the action that moves it on. */
function Notice({
  title,
  lead,
  action,
}: {
  title: string;
  lead?: string;
  action?: { label: string; onSelect(): void } | undefined;
}) {
  return (
    <div style={CENTER}>
      <h1 style={NOTICE_TITLE}>{title}</h1>
      {lead ? <p style={{ ...LEAD, maxInlineSize: 420 }}>{lead}</p> : null}
      {action ? (
        <Button variant="primary" onClick={action.onSelect}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}

/** The overview being read, refused, or failed with "Réessayer". */
function Waiting({
  state,
  onRetry,
  m,
}: {
  state: "loading" | "failed" | "forbidden";
  onRetry(): void;
  m: Messages;
}) {
  if (state === "loading") return <SkeletonList label={m["tickets.load.loading"]()} />;
  if (state === "forbidden") return <Notice title={m["tickets.load.forbidden"]()} />;
  return (
    <div role="alert" style={ALERT}>
      <span>{m["tickets.load.failed"]()}</span>
      <Button onClick={onRetry}>{m["tickets.load.retry"]()}</Button>
    </div>
  );
}

/**
 * The Tickets window (KO-901, boards FinTickets and FinTicketsDecoupage): the signed version the desktop follows, its
 * sprints once its tickets exist (KO-903), else the breakdown Koklo proposes (KO-902). Before the
 * client signed any version it says so and opens Versions.
 */
export default function TicketsScreen({ path, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(ticketsMessages, locale), [locale]);
  const { openApp, hasApp } = useShell();
  const { state, reload } = useOverview();
  // The sprint of the ticket shown, once its page read it: its trail and its line in the sidebar.
  const [ticketSprint, setTicketSprint] = useState<{ key: string; sprint: number } | null>(null);
  const data = state.kind === "read" ? state.data : undefined;
  const version = data?.version ?? null;
  const page = data ? pageOf(path, data) : undefined;
  const ticket = typeof page === "object" && "ticket" in page ? page.ticket : null;
  const comparing = typeof page === "object" && "ticket" in page && page.compare === true;
  const sprintShown =
    typeof page !== "object"
      ? null
      : ticket === null
        ? (page.sprint ?? null)
        : ticketSprint?.key === ticket
          ? ticketSprint.sprint
          : null;
  const onTicketSprint = useCallback(
    (sprint: number) => ticket && setTicketSprint({ key: ticket, sprint }),
    [ticket],
  );
  const openTicket = useCallback((key: string) => navigate(ticketRoute(key)), [navigate]);
  const trail = (
    <WindowBreadcrumb
      label={m["tickets.trail.label"]()}
      items={
        version && page
          ? page === "sprints"
            ? [{ id: "sprints", label: m["tickets.trail.sprints"]() }]
            : page === "agents"
              ? [{ id: "agents", label: m["tickets.sidebar.agents"]() }]
              : page === "breakdown"
                ? [
                    {
                      id: "breakdown",
                      label: m["tickets.trail.breakdown"]({ version: version.number }),
                    },
                  ]
                : ticket === null
                  ? [
                      {
                        id: "sprint",
                        label: m["tickets.sidebar.sprint"]({ number: page.sprint ?? 0 }),
                      },
                    ]
                  : [
                      sprintShown === null
                        ? {
                            id: "sprints",
                            label: m["tickets.trail.sprints"](),
                            onSelect: () => navigate(SPRINTS_ROUTE),
                          }
                        : {
                            id: "sprint",
                            label: m["tickets.sidebar.sprint"]({ number: sprintShown }),
                            onSelect: () => navigate(sprintRoute(sprintShown)),
                          },
                      comparing
                        ? {
                            id: "ticket",
                            label: ticket,
                            onSelect: () => navigate(ticketRoute(ticket)),
                          }
                        : { id: "ticket", label: ticket },
                      ...(comparing
                        ? [{ id: "compare", label: m["tickets.trail.compare"]() }]
                        : []),
                    ]
          : []
      }
    />
  );
  if (state.kind !== "read") {
    return (
      <>
        {trail}
        <div style={PAGE}>
          <Waiting state={state.kind} onRetry={reload} m={m} />
        </div>
      </>
    );
  }
  if (!version || !page) {
    return (
      <>
        {trail}
        <Notice
          title={m["tickets.noVersion.title"]()}
          lead={m["tickets.noVersion.lead"]()}
          action={
            hasApp(VERSIONS_APP)
              ? { label: m["tickets.noVersion.open"](), onSelect: () => openApp(VERSIONS_APP) }
              : undefined
          }
        />
      </>
    );
  }
  return (
    <>
      {trail}
      <TicketsSidebar
        data={state.data}
        page={page}
        sprintShown={sprintShown}
        onNavigate={navigate}
        m={m}
      />
      <div style={PAGE}>
        {page === "sprints" ? (
          <SprintsPage
            version={version.number}
            onBreakdown={() => navigate(BREAKDOWN_ROUTE)}
            onSprint={(number) => navigate(sprintRoute(number))}
            onTicket={openTicket}
            m={m}
          />
        ) : page === "agents" ? (
          <AgentsPage m={m} />
        ) : page === "breakdown" ? (
          <BreakdownPage version={version.number} onCreated={() => navigate(SPRINTS_ROUTE)} m={m} />
        ) : ticket !== null && comparing ? (
          <ComparePage
            key={`${ticket}-compare`}
            ticket={ticket}
            onBack={() => navigate(ticketRoute(ticket))}
            onSprint={onTicketSprint}
            m={m}
          />
        ) : ticket !== null ? (
          <TicketPage
            key={ticket}
            ticket={ticket}
            onBack={(sprint) => navigate(sprint === null ? SPRINTS_ROUTE : sprintRoute(sprint))}
            onSprint={onTicketSprint}
            onCompare={() => navigate(compareRoute(ticket))}
            m={m}
          />
        ) : (
          <SprintPage
            key={page.sprint}
            version={version.number}
            number={page.sprint ?? 0}
            onBack={() => navigate(SPRINTS_ROUTE)}
            onTicket={openTicket}
            m={m}
          />
        )}
      </div>
    </>
  );
}
