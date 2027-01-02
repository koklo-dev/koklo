import type { bindMessages } from "@koklo/kit";
import { avatarToneOf, initialsOf, readOf, useModuleHost, useShell } from "@koklo/shell";
import { Button, SkeletonList, Table, type TableColumn } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import type { ticketsMessages } from "../../messages.ts";
import type { AgentActivityRead } from "../../operations/agent-activity.ts";
import { ALERT, CELL, CELL_MUTED, H1, HEAD, LEAD, SECTION_TITLE } from "./styles.ts";

type Messages = ReturnType<typeof bindMessages<typeof ticketsMessages>>;

/** The Agents app, where an agent's sheet opens (KO-909). */
const AGENTS_APP = "agents";

const ROLES = ["owner", "admin", "dev", "designer", "client", "business"] as const;
type Role = (typeof ROLES)[number];

/**
 * The platform's `agents.list`, as this window reads it (a module never imports another's code): the team's agents
 * and the agency's people, and the MCP door's address the command names.
 */
interface TeamRead {
  readonly agents: readonly {
    readonly id: string;
    readonly client: "claude-code" | "codex" | "cursor" | "other";
    readonly person: { readonly id: string; readonly name: string; readonly role: Role | null };
    readonly paused: unknown;
  }[];
  readonly people: readonly { readonly id: string; readonly name: string; readonly role: Role }[];
  readonly mcpUrl: string;
}

/** One line of the view: an agent with its person, or a builder without agent. */
export interface TeamLine {
  readonly key: string;
  readonly agentId: string | null;
  readonly name: string;
  readonly client: TeamRead["agents"][number]["client"] | null;
  readonly role: Role | null;
  readonly paused: boolean;
  readonly activity: AgentActivityRead | null;
}

/**
 * The view's lines (board FinTicketsAgents): every agent of the team with what it does now, then each Developer and
 * Designer who has none, who builds or reviews without one.
 */
export function teamLines(team: TeamRead, activities: readonly AgentActivityRead[]): TeamLine[] {
  const withAgent = new Set(team.agents.map((agent) => agent.person.id));
  return [
    ...team.agents.map((agent) => ({
      key: agent.id,
      agentId: agent.id,
      name: agent.person.name,
      client: agent.client,
      role: agent.person.role,
      paused: Boolean(agent.paused),
      activity: activities.find((line) => line.agentId === agent.id) ?? null,
    })),
    ...team.people
      .filter(
        (person) =>
          !withAgent.has(person.id) && (person.role === "dev" || person.role === "designer"),
      )
      .map((person) => ({
        key: `person-${person.id}`,
        agentId: null,
        name: person.name,
        client: null,
        role: person.role,
        paused: false,
        activity: null,
      })),
  ];
}

/** The same command as the Agents app's for Claude Code: one command for both (KO-910). */
export const commandOf = (mcpUrl: string) => `claude mcp add --transport http koklo ${mcpUrl}`;

/** `Développeur`: the role's name in the reader's language. */
function roleName(m: Messages, role: Role | null): string {
  switch (role) {
    case "owner":
      return m["tickets.agents.roleOwner"]();
    case "admin":
      return m["tickets.agents.roleAdmin"]();
    case "dev":
      return m["tickets.agents.roleDev"]();
    case "designer":
      return m["tickets.agents.roleDesigner"]();
    case "client":
      return m["tickets.agents.roleClient"]();
    case "business":
      return m["tickets.agents.roleBusiness"]();
    default:
      return m["tickets.agents.roleOther"]();
  }
}

const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const clientKey = (client: TeamLine["client"]) =>
  client === "claude-code" ? "claudeCode" : (client ?? "none");

const dot = (on: boolean): CSSProperties => ({
  display: "inline-block",
  flex: "none",
  inlineSize: 8,
  blockSize: 8,
  borderRadius: "50%",
  background: on ? "var(--ko-green)" : "var(--ko-border-strong)",
});
const CONNECT: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 11,
  padding: "18px 20px 19px",
  border: "1px solid var(--ko-border)",
  borderRadius: 16,
};
const COMMAND: CSSProperties = {
  flex: 1,
  minInlineSize: 0,
  padding: "10px 14px",
  border: "1px solid var(--ko-border)",
  borderRadius: 12,
  background: "var(--ko-sunken)",
  fontFamily: "var(--ko-font-mono)",
  fontSize: 14,
  // One line where it fits; on a phone it wraps rather than scroll a box no keyboard reaches (KO-913).
  overflowWrap: "anywhere",
};

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly team: TeamRead; readonly activities: AgentActivityRead[] };

function useTeam() {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    Promise.all([
      read<TeamRead>("agents.list", {}),
      read<{ agents: AgentActivityRead[] }>("tickets.agentActivity", { projectId }).then(
        (answer) => answer.agents,
        () => [],
      ),
    ]).then(
      ([team, activities]) =>
        mine === latest.current && setState({ kind: "read", team, activities }),
      () =>
        mine === latest.current &&
        setState((before) => (before.kind === "read" ? before : { kind: "failed" })),
    );
  }, [read, projectId]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}

/**
 * The Tickets app's `Agents` (board FinTicketsAgents): the team's coding agents and who builds without one, with what
 * each does now on the version's tickets, and the command to connect one's own agent. A line with an agent opens its
 * sheet in the Agents app where it is on.
 */
export function AgentsPage({ m }: { m: Messages }) {
  const { state, reload } = useTeam();
  const { openApp, hasApp } = useShell();
  const [copied, setCopied] = useState(false);
  if (state.kind === "loading") return <SkeletonList label={m["tickets.load.loading"]()} />;
  if (state.kind === "failed") {
    return (
      <div role="alert" style={ALERT}>
        <span>{m["tickets.agents.failed"]()}</span>
        <Button onClick={reload}>{m["tickets.load.retry"]()}</Button>
      </div>
    );
  }
  const lines = teamLines(state.team, state.activities);
  const command = commandOf(state.team.mcpUrl);
  const sheets = hasApp(AGENTS_APP);
  const columns: TableColumn<TeamLine>[] = [
    {
      id: "person",
      header: <span>{m["tickets.agents.person"]()}</span>,
      width: "35%",
      cell: (line) => (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10, minBlockSize: 34 }}>
          <span
            aria-hidden="true"
            className="ko-shell-avatar"
            data-tone={avatarToneOf(line.name)}
            style={{ inlineSize: 28, blockSize: 28, fontSize: 11, flex: "none" }}
          >
            {initialsOf(line.name)}
          </span>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{firstNameOf(line.name)}</span>
        </span>
      ),
    },
    {
      id: "agent",
      header: <span>{m["tickets.agents.agent"]()}</span>,
      width: "16%",
      cell: (line) => (
        <span style={line.client ? CELL : { ...CELL, ...CELL_MUTED }}>
          {m["tickets.agents.client"]({ client: clientKey(line.client) })}
        </span>
      ),
    },
    {
      id: "role",
      header: <span>{m["tickets.agents.role"]()}</span>,
      width: "13%",
      cell: (line) => <span style={{ ...CELL, ...CELL_MUTED }}>{roleName(m, line.role)}</span>,
    },
    {
      id: "now",
      header: <span>{m["tickets.agents.now"]()}</span>,
      cell: (line) => (
        <span style={{ ...CELL, display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span aria-hidden="true" style={dot(!line.paused && line.activity !== null)} />
          {line.paused
            ? m["tickets.agents.paused"]()
            : line.activity
              ? m["tickets.agents.activity"]({ key: line.activity.key, now: line.activity.now })
              : line.agentId
                ? m["tickets.agents.idle"]()
                : m["tickets.agents.without"]({ role: line.role ?? "other" })}
        </span>
      ),
    },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ ...HEAD, gap: 2 }}>
        <h1 style={H1}>{m["tickets.agents.title"]()}</h1>
        <p style={LEAD}>{m["tickets.agents.lead"]()}</p>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <Table<TeamLine>
          className="ko-table--list ko-table--stack"
          label={m["tickets.agents.label"]()}
          rows={lines}
          rowKey={(line) => line.key}
          columns={columns}
          {...(sheets
            ? {
                onRowClick: (line: TeamLine) =>
                  line.agentId ? openApp(AGENTS_APP, `/agent/${line.agentId}`) : undefined,
              }
            : {})}
          empty={<p style={LEAD}>{m["tickets.agents.empty"]()}</p>}
        />
        {lines.length > 0 ? (
          <p
            style={{
              margin: 0,
              fontSize: 14,
              color: "var(--ko-muted)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {m["tickets.agents.range"]({ total: lines.length })}
          </p>
        ) : null}
      </div>
      <section style={CONNECT} aria-labelledby="tickets-agents-connect">
        <h2 id="tickets-agents-connect" style={SECTION_TITLE}>
          {m["tickets.agents.connectTitle"]()}
        </h2>
        <p style={LEAD}>{m["tickets.agents.connectLead"]()}</p>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <code style={COMMAND}>{command}</code>
          <Button
            icon="content_copy"
            onClick={() =>
              void navigator.clipboard?.writeText(command).then(
                () => setCopied(true),
                () => undefined,
              )
            }
          >
            {copied ? m["tickets.agents.copied"]() : m["tickets.agents.copy"]()}
          </Button>
        </div>
      </section>
    </div>
  );
}
