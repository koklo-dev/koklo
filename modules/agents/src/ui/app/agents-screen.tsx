import { bindMessages } from "@koklo/kit";
import {
  type AppWindowProps,
  readOf,
  useModuleHost,
  useShell,
  useWindowSubtitle,
  WindowBreadcrumb,
  WindowSidebarSection,
} from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type ActivityRead,
  type AgentsRead,
  agentRoute,
  CONNECT_ROUTE,
  clientKey,
  connecting,
  firstNameOf,
  LIST_ROUTE,
  type Page,
  pageOf,
} from "../../domain/agents.ts";
import { agentsMessages } from "../../messages.ts";
import { ConnectPage } from "./connect.tsx";
import { AgentsList } from "./list.tsx";
import { AgentSheet } from "./sheet.tsx";
import { ALERT, CENTER, NOTICE_TITLE, PAGE } from "./styles.ts";

export type Messages = ReturnType<typeof bindMessages<typeof agentsMessages>>;

/** The Tickets app, where an agent's ticket opens (KO-905), and which says what each agent does now. */
export const TICKETS_APP = "tickets";

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "forbidden" }
  | {
      readonly kind: "read";
      readonly data: AgentsRead;
      /** `tickets.agentActivity` of the open project; empty where the Tickets app is off or could not say. */
      readonly activities: readonly ActivityRead[];
    };

/**
 * `agents.list`, with what each agent does now where the Tickets app is on (`tickets.agentActivity` of the open
 * project), read again when the project changed; what was read stays when a later read fails.
 */
function useAgents() {
  const host = useModuleHost();
  const { projectId, onChanged, errorOf } = host;
  const { hasApp } = useShell();
  const tickets = hasApp(TICKETS_APP) && projectId !== undefined;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    const activities = tickets
      ? read<{ agents: ActivityRead[] }>("tickets.agentActivity", { projectId }).then(
          (answer) => answer.agents,
          // The list stands without it: `En ce moment` then says no ticket.
          () => [],
        )
      : Promise.resolve([]);
    Promise.all([read<AgentsRead>("agents.list", {}), activities]).then(
      ([data, lines]) =>
        mine === latest.current && setState({ kind: "read", data, activities: lines }),
      (error: unknown) => {
        if (mine !== latest.current) return;
        const forbidden = errorOf(error)?.key === "kit.error.forbidden";
        setState((before) =>
          before.kind === "read" ? before : { kind: forbidden ? "forbidden" : "failed" },
        );
      },
    );
  }, [read, errorOf, projectId, tickets]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}

/**
 * The sidebar (boards FinAgents*): `Agents` with their count, `Ce qu’ils ont fait` and `Droits` (their pages come with
 * KO-911: shown, opening nothing yet), `Brancher un agent` (KO-910), then `Par personne` with each person's first name
 * and her agent's product, which opens its sheet.
 */
function AgentsSidebar({
  data,
  page,
  onNavigate,
  m,
}: {
  data: AgentsRead;
  page: Page;
  onNavigate(path: string): void;
  m: Messages;
}) {
  return (
    <>
      <WindowSidebarSection
        label={m["agents.app.title"]()}
        hideLabel
        entries={[
          {
            id: "agents",
            label: m["agents.sidebar.agents"](),
            icon: "smart_toy",
            count: data.agents.length,
            current: page.kind === "list",
            onSelect: () => onNavigate(LIST_ROUTE),
          },
          {
            id: "actions",
            label: m["agents.sidebar.actions"](),
            icon: "history",
            disabled: true,
            onSelect: () => undefined,
          },
          {
            id: "rights",
            label: m["agents.sidebar.rights"](),
            icon: "shield_person",
            disabled: true,
            onSelect: () => undefined,
          },
          {
            id: "connect",
            label: m["agents.sidebar.connect"](),
            icon: "cable",
            current: connecting(page),
            onSelect: () => onNavigate(CONNECT_ROUTE),
          },
        ]}
      />
      {data.agents.length > 0 ? (
        <WindowSidebarSection
          label={m["agents.sidebar.byPerson"]()}
          entries={data.agents.map((agent) => ({
            id: `agent-${agent.id}`,
            label: firstNameOf(agent.person.name),
            count: m["agents.word.client"]({ client: clientKey(agent.client) }),
            current: page.kind === "agent" && page.id === agent.id,
            onSelect: () => onNavigate(agentRoute(agent.id)),
          }))}
        />
      ) : null}
    </>
  );
}

function Waiting({
  state,
  onRetry,
  m,
}: {
  state: "loading" | "failed" | "forbidden";
  onRetry(): void;
  m: Messages;
}) {
  if (state === "loading") return <SkeletonList label={m["agents.load.loading"]()} />;
  if (state === "forbidden") {
    return (
      <div style={CENTER}>
        <h1 style={NOTICE_TITLE}>{m["agents.load.forbidden"]()}</h1>
      </div>
    );
  }
  return (
    <div role="alert" style={ALERT}>
      <span>{m["agents.load.failed"]()}</span>
      <Button onClick={onRetry}>{m["agents.load.retry"]()}</Button>
    </div>
  );
}

/**
 * The Agents window (KO-909, boards FinAgents, FinAgentsLea, FinAgentsFiche, FinAgentsPause): the team's agents, and
 * an agent's sheet where it is paused, resumed or unplugged; connecting an agent (KO-910, boards FinAgentsBrancher,
 * FinAgentsAutoriser, FinAgentsBranche). Never a token.
 */
export default function AgentsScreen({ path, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(agentsMessages, locale), [locale]);
  const { state, reload } = useAgents();
  const page = pageOf(path);
  const data = state.kind === "read" ? state.data : undefined;
  // A person without agent reads "Votre agent, vos droits" under the app's name (board FinAgentsLea).
  useWindowSubtitle(data && !data.you.hasAgent ? m["agents.app.subtitleNone"]() : undefined);
  const shown = page.kind === "agent" ? data?.agents.find((agent) => agent.id === page.id) : null;
  const trail = (
    <WindowBreadcrumb
      label={m["agents.trail.label"]()}
      items={
        page.kind === "agent"
          ? [
              {
                id: "agents",
                label: m["agents.trail.agents"](),
                onSelect: () => navigate(LIST_ROUTE),
              },
              ...(shown
                ? [
                    {
                      id: "agent",
                      label: m["agents.trail.agent"]({
                        client: m["agents.word.client"]({ client: clientKey(shown.client) }),
                        name: firstNameOf(shown.person.name),
                      }),
                    },
                  ]
                : []),
            ]
          : connecting(page)
            ? [
                {
                  id: "agents",
                  label: m["agents.trail.agents"](),
                  onSelect: () => navigate(LIST_ROUTE),
                },
                { id: "connect", label: m["agents.connect.title"]() },
              ]
            : [{ id: "agents", label: m["agents.trail.agents"]() }]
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
  return (
    <>
      {trail}
      <AgentsSidebar data={state.data} page={page} onNavigate={navigate} m={m} />
      <div style={PAGE}>
        {page.kind === "agent" ? (
          <AgentSheet
            key={page.id}
            agentId={page.id}
            activity={state.activities.find((line) => line.agentId === page.id) ?? null}
            onBack={() => navigate(LIST_ROUTE)}
            onChanged={reload}
            m={m}
          />
        ) : page.kind === "list" ? (
          <AgentsList
            data={state.data}
            activities={state.activities}
            onAgent={(id) => navigate(agentRoute(id))}
            onConnect={() => navigate(CONNECT_ROUTE)}
            m={m}
          />
        ) : (
          <ConnectPage
            key={page.kind === "authorize" ? page.id : page.kind}
            data={state.data}
            page={page}
            onAgent={(id) => {
              reload();
              navigate(agentRoute(id));
            }}
            m={m}
          />
        )}
      </div>
    </>
  );
}
