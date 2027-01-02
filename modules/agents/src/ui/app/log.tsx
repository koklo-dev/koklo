import type { Formatter } from "@koklo/kit/format";
import { readOf, useModuleHost, useShell } from "@koklo/shell";
import {
  Button,
  Icon,
  Pagination,
  SearchField,
  SkeletonList,
  Table,
  type TableColumn,
  useFormat,
} from "@koklo/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type ActionsRead,
  type AgentActionRead,
  type AgentClient,
  clientKey,
  firstNameOf,
  type LoggedActionRead,
} from "../../domain/agents.ts";
import type { Messages } from "./agents-screen.tsx";
import { dayOf, timeOf } from "./list.tsx";
import { ALERT, H1, HEAD, LEAD, MUTED, SMALL } from "./styles.ts";

/** When an action happened: `Aujourd’hui 10 h 42`, `Hier 18 h 40`, else its date and time. */
export function whenOf(m: Messages, format: Formatter, at: string): string {
  const when = new Date(at);
  const time = timeOf(m, format, when);
  const day = dayOf(format, when);
  if (day === "today") return m["agents.actions.today"]({ time });
  if (day === "yesterday") return m["agents.actions.yesterday"]({ time });
  return `${format.date(when, { day: "numeric", month: "short" })} ${time}`;
}

/** `Claude Code · Moussa`: the agent's product and its person's first name. */
export const agentLabel = (m: Messages, client: AgentClient, person: string): string =>
  m["agents.actions.by"]({
    client: m["agents.word.client"]({ client: clientKey(client) }),
    name: firstNameOf(person),
  });

/** The table of agents' actions (boards FinAgentsActions and the sheet's `Dernières actions`). */
export function actionColumns<Row extends AgentActionRead>(
  m: Messages,
  format: Formatter,
  agentOf: (row: Row) => string,
): TableColumn<Row>[] {
  return [
    // The boards' fixed columns (their words 186 px apart, the first after 18 px, the others after 8): what the agent
    // did takes the rest.
    {
      id: "when",
      header: <span>{m["agents.actions.when"]()}</span>,
      width: "196px",
      cell: (action) => (
        <span style={{ fontSize: 14, ...MUTED }}>{whenOf(m, format, action.occurredAt)}</span>
      ),
    },
    {
      id: "agent",
      header: <span>{m["agents.actions.agent"]()}</span>,
      width: "186px",
      cell: (action) => <span style={{ fontSize: 14 }}>{agentOf(action)}</span>,
    },
    {
      id: "what",
      header: <span>{m["agents.actions.what"]()}</span>,
      // A 24 px line gives the rows the boards' 41 px.
      cell: (action) => (
        <span
          style={{ display: "inline-block", lineHeight: "24px", fontSize: 15, fontWeight: 600 }}
        >
          {action.text}
        </span>
      ),
    },
    {
      id: "where",
      header: <span>{m["agents.actions.where"]()}</span>,
      width: "126px",
      cell: (action) => <span style={{ fontSize: 14, ...MUTED }}>{action.where ?? ""}</span>,
    },
    {
      id: "open",
      header: <span className="ko-visually-hidden">{m["agents.list.open"]()}</span>,
      width: "50px",
      cell: () => <Icon name="chevron_right" size={20} directional className="ko-table__chevron" />,
    },
  ];
}

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly data: ActionsRead };

/** How long the search waits after the last key before it asks again. */
const SEARCH_DELAY_MS = 250;

/** `agents.actions` for a page, a search and a person, read again when something changed. */
function useActions(page: number, query: string, person: string | null) {
  const host = useModuleHost();
  const { onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    const input = {
      page,
      ...(query.trim() ? { query: query.trim() } : {}),
      ...(person ? { personId: person } : {}),
    };
    read<ActionsRead>("agents.actions", input).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      () => {
        if (mine !== latest.current) return;
        setState((before) => (before.kind === "read" ? before : { kind: "failed" }));
      },
    );
  }, [read, page, query, person]);
  useEffect(() => {
    const wait = setTimeout(reload, query ? SEARCH_DELAY_MS : 0);
    return () => clearTimeout(wait);
  }, [reload, query]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}

/**
 * What the agents did (KO-911, board FinAgentsActions): every action of an agent with the person it acts for, newest
 * first, 10 a page, searched by its words; `Par personne` keeps one person's agents. A row opens the app it happened
 * in. Nothing is erased, an unplugged agent's actions included.
 */
export function ActionsPage({
  person,
  personName,
  onAll,
  m,
}: {
  /** One person's agents only (her id), else everyone's. */
  person: string | null;
  /** Her name, when she still has an agent plugged in. */
  personName: string | null;
  /** Back to everyone's actions. */
  onAll(): void;
  m: Messages;
}) {
  const format = useFormat();
  const { openApp, hasApp } = useShell();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const { state, reload } = useActions(page, query, person);
  const title = m["agents.log.title"]();
  const search = (value: string) => {
    setQuery(value);
    setPage(1);
  };
  const body = () => {
    if (state.kind === "loading") return <SkeletonList label={m["agents.load.loading"]()} />;
    if (state.kind === "failed") {
      return (
        <div role="alert" style={ALERT}>
          <span>{m["agents.log.failed"]()}</span>
          <Button onClick={reload}>{m["agents.load.retry"]()}</Button>
        </div>
      );
    }
    const { data } = state;
    const from = data.total === 0 ? 0 : (data.page - 1) * data.perPage + 1;
    const to = Math.min(data.total, data.page * data.perPage);
    return (
      // The board puts the table 14 px under the lead and the pager 14 px under it, not the page's 16.
      <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBlockStart: -2 }}>
        <Table<LoggedActionRead>
          className="ko-table--list ko-table--stack"
          label={m["agents.log.label"]()}
          rows={data.actions}
          rowKey={(action) => action.id}
          columns={actionColumns<LoggedActionRead>(m, format, (action) =>
            agentLabel(m, action.agent.client, action.agent.person.name),
          )}
          onRowClick={(action) => {
            if (action.appId && hasApp(action.appId)) openApp(action.appId);
          }}
          empty={
            <p style={LEAD}>
              {query.trim()
                ? m["agents.log.noResult"]({ query: query.trim() })
                : m["agents.log.empty"]()}
            </p>
          }
        />
        {data.total > data.perPage ? (
          <Pagination
            total={data.total}
            page={data.page}
            perPage={data.perPage}
            onPageChange={setPage}
            labels={{
              navigation: m["agents.log.pages"](),
              previous: m["agents.table.previous"](),
              next: m["agents.table.next"](),
              page: (number) => m["agents.table.page"]({ page: number }),
            }}
            formatRange={(shown) => m["agents.table.range"](shown)}
          />
        ) : data.total > 0 ? (
          <p style={{ ...SMALL, fontVariantNumeric: "tabular-nums" }}>
            {m["agents.table.range"]({ from, to, total: data.total })}
          </p>
        ) : null}
      </div>
    );
  };
  return (
    <>
      <div style={{ ...HEAD, alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minInlineSize: 0 }}>
          <h1 style={H1}>{title}</h1>
          <p style={LEAD}>{m["agents.log.lead"]()}</p>
        </div>
        <div style={{ inlineSize: 276, maxInlineSize: "100%" }}>
          <SearchField
            value={query}
            onChange={search}
            label={m["agents.log.search"]()}
            placeholder={m["agents.log.search"]()}
            clearLabel={m["agents.log.clear"]()}
          />
        </div>
      </div>
      {person ? (
        <p style={{ ...SMALL, display: "flex", alignItems: "center", gap: 10 }}>
          <span>
            {personName
              ? m["agents.log.ofPerson"]({ name: firstNameOf(personName) })
              : m["agents.log.ofSomeone"]()}
          </span>
          <Button variant="quiet" size="sm" onClick={onAll}>
            {m["agents.log.all"]()}
          </Button>
        </p>
      ) : null}
      {body()}
    </>
  );
}
