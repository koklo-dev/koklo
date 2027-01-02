import type { Formatter } from "@koklo/kit/format";
import { avatarToneOf, initialsOf } from "@koklo/shell";
import { Button, Icon, Pagination, paginate, Table, type TableColumn, useFormat } from "@koklo/ui";
import { type CSSProperties, useState } from "react";
import {
  type ActivityRead,
  type AgentRead,
  type AgentsRead,
  clientKey,
  dateOf,
  nowOf,
} from "../../domain/agents.ts";
import type { Messages } from "./agents-screen.tsx";
import { BOX, dot, H1, HEAD, LEAD, MUTED, SMALL } from "./styles.ts";

/** 10 agents a page: the pager shows past 10 (`1–3 sur 3` alone below). */
const PER_PAGE = 10;

const CELL: CSSProperties = { fontSize: 14 };

/** `18 h 40`: the time of an instant in the reader's zone, as the boards write it. */
export function timeOf(m: Messages, format: Formatter, at: Date): string {
  const [hour = "0", minute = "00"] = format
    .time(at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .split(/\D+/);
  return m["agents.word.time"]({ hour: String(Number(hour)), minute });
}

/** Whether an instant falls on the reader's today, yesterday, or before. */
export function dayOf(
  format: Formatter,
  at: Date,
  now = new Date(),
): "today" | "yesterday" | "before" {
  const day = format.calendarDateOf(at);
  if (day === format.calendarDateOf(now)) return "today";
  return day === format.calendarDateOf(new Date(now.getTime() - 86_400_000))
    ? "yesterday"
    : "before";
}

/** When it last acted: `il y a 2 min` today, `hier, 18 h 40`, else its date; `Jamais` before its first action. */
export function lastActionOf(
  m: Messages,
  format: Formatter,
  at: AgentRead["lastUsedAt"],
  now = new Date(),
): string {
  if (!at) return m["agents.list.never"]();
  const when = dateOf(at);
  const day = dayOf(format, when, now);
  if (day === "today") return format.relative(when, { now, style: "short" });
  if (day === "yesterday") return m["agents.list.yesterday"]({ time: timeOf(m, format, when) });
  return format.date(when, { day: "numeric", month: "short" });
}

/** The person's avatar in her tone, and her name. */
export function Person({ name, size = 28 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="ko-shell-avatar"
      data-tone={avatarToneOf(name)}
      style={{ inlineSize: size, blockSize: size, fontSize: size > 40 ? 20 : 11, flex: "none" }}
    >
      {initialsOf(name)}
    </span>
  );
}

function columns(
  m: Messages,
  format: Formatter,
  activities: readonly ActivityRead[],
): TableColumn<AgentRead>[] {
  return [
    {
      id: "person",
      header: <span>{m["agents.list.person"]()}</span>,
      width: "25%",
      cell: (agent) => (
        // Two pixels above and below the avatar give the rows the board's 49 px.
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10, paddingBlock: 2 }}>
          <Person name={agent.person.name} />
          <span style={{ fontSize: 15, fontWeight: 600 }}>{agent.person.name}</span>
        </span>
      ),
    },
    {
      id: "agent",
      header: <span>{m["agents.list.agent"]()}</span>,
      width: "14%",
      cell: (agent) => (
        <span style={CELL}>{m["agents.word.client"]({ client: clientKey(agent.client) })}</span>
      ),
    },
    {
      id: "machine",
      header: <span>{m["agents.list.machine"]()}</span>,
      width: "20%",
      cell: (agent) => (
        <span style={{ ...CELL, ...MUTED }}>{agent.machine ?? m["agents.list.noMachine"]()}</span>
      ),
    },
    {
      id: "now",
      header: <span>{m["agents.list.now"]()}</span>,
      width: "25%",
      cell: (agent) => {
        const now = nowOf(agent, activities);
        return (
          <span style={{ ...CELL, display: "inline-flex", alignItems: "center", gap: 9 }}>
            <span aria-hidden="true" style={dot(now.kind === "working")} />
            {now.kind === "paused"
              ? m["agents.list.paused"]()
              : now.kind === "working"
                ? m["agents.list.activity"]({ key: now.activity.key, now: now.activity.now })
                : m["agents.list.idle"]()}
          </span>
        );
      },
    },
    {
      id: "last",
      header: <span>{m["agents.list.last"]()}</span>,
      cell: (agent) => (
        <span style={{ ...CELL, ...MUTED }}>{lastActionOf(m, format, agent.lastUsedAt)}</span>
      ),
    },
    {
      id: "open",
      header: <span className="ko-visually-hidden">{m["agents.list.open"]()}</span>,
      width: "50px",
      cell: () => <Icon name="chevron_right" size={20} directional className="ko-table__chevron" />,
    },
  ];
}

/** Léa has no agent yet (board FinAgentsLea): what hers could do with her role's rights, and where to plug it in. */
function NoAgentCard({ data, onConnect, m }: { data: AgentsRead; onConnect(): void; m: Messages }) {
  return (
    <div
      style={{
        ...BOX,
        display: "flex",
        alignItems: "center",
        gap: 18,
        padding: "20px 22px",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          inlineSize: 48,
          blockSize: 48,
          flex: "none",
          borderRadius: 12,
          background: "linear-gradient(135deg, #22b8cf, #0c8599)",
          color: "#fff",
        }}
      >
        <Icon name="smart_toy" size={26} />
      </span>
      <div style={{ flex: 1, minInlineSize: 0 }}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{m["agents.none.title"]()}</h2>
        <p style={{ ...LEAD, marginBlockStart: 4 }}>
          {m["agents.none.lead"]({
            reach: data.you.reach === "read" ? "other" : data.you.reach,
            role: m["agents.word.role"]({ role: data.you.role ?? "other" }),
          })}
        </p>
      </div>
      {data.you.canConnect ? (
        <Button variant="primary" onClick={onConnect}>
          {m["agents.none.connect"]()}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The team's agents (boards FinAgents, FinAgentsLea): each person with her agent, its machine, what it does now and its
 * last action, 10 a page; a row opens the agent's sheet. Never a token.
 */
export function AgentsList({
  data,
  activities,
  onAgent,
  onConnect,
  m,
}: {
  data: AgentsRead;
  activities: readonly ActivityRead[];
  onAgent(id: string): void;
  /** `Brancher un agent` (KO-910). */
  onConnect(): void;
  m: Messages;
}) {
  const format = useFormat();
  const [page, setPage] = useState(1);
  const view = paginate(data.agents.length, page, PER_PAGE);
  const none = !data.you.hasAgent;
  return (
    <>
      <div style={HEAD}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minInlineSize: 0 }}>
          <h1 style={H1}>{none ? m["agents.list.titleNone"]() : m["agents.list.title"]()}</h1>
          <p style={LEAD}>{m["agents.list.lead"]()}</p>
        </div>
        {none ? null : (
          <Button variant="secondary" onClick={onConnect}>
            {m["agents.list.connect"]()}
          </Button>
        )}
      </div>
      {none ? <NoAgentCard data={data} onConnect={onConnect} m={m} /> : null}
      <Table<AgentRead>
        className="ko-table--list ko-table--stack"
        label={m["agents.list.label"]()}
        rows={data.agents.slice(view.from - 1, view.to)}
        rowKey={(agent) => agent.id}
        columns={columns(m, format, activities)}
        onRowClick={(agent) => onAgent(agent.id)}
        empty={
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>
              {m["agents.list.emptyTitle"]()}
            </h2>
            <p style={LEAD}>{m["agents.list.emptyLead"]()}</p>
          </div>
        }
      />
      {data.agents.length > PER_PAGE ? (
        <Pagination
          total={view.total}
          page={view.page}
          perPage={PER_PAGE}
          onPageChange={setPage}
          labels={{
            navigation: m["agents.table.pages"](),
            previous: m["agents.table.previous"](),
            next: m["agents.table.next"](),
            page: (number) => m["agents.table.page"]({ page: number }),
          }}
          formatRange={(shown) => m["agents.table.range"](shown)}
        />
      ) : data.agents.length > 0 ? (
        <p style={{ ...SMALL, fontVariantNumeric: "tabular-nums" }}>
          {m["agents.table.range"]({ from: view.from, to: view.to, total: view.total })}
        </p>
      ) : null}
      <p style={SMALL}>{m["agents.list.footer"]()}</p>
    </>
  );
}
