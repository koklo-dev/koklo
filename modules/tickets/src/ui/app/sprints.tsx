import type { bindMessages } from "@koklo/kit";
import type { Formatter } from "@koklo/kit/format";
import { avatarToneOf, initialsOf, readOf, useModuleHost } from "@koklo/shell";
import {
  Button,
  Icon,
  Pagination,
  paginate,
  SearchField,
  SkeletonList,
  Table,
  type TableColumn,
  useFormat,
} from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import type { ticketsMessages } from "../../messages.ts";
import type { SearchRead, SprintsRead } from "../../operations/sprints.ts";
import {
  ALERT,
  CELL_MUTED,
  CENTER,
  ELLIPSIS,
  H1,
  LEAD,
  NOTICE_TITLE,
  opensOn,
  PLAIN_BUTTON,
  SECTION_TITLE,
} from "./styles.ts";

type Messages = ReturnType<typeof bindMessages<typeof ticketsMessages>>;
type Sprint = SprintsRead["sprints"][number];
type WaitingRow = SprintsRead["waiting"][number];

/** 10 sprints a page: the pager shows past 10 (`1–2 sur 2` alone below). */
const PER_PAGE = 10;
/** The search waits for the person to stop typing. */
const SEARCH_DELAY = 200;

type Read<Data> =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly data: Data };

/** `tickets.sprints` for the version the window follows, read again when something changed. */
function useSprints(version: string) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read<SprintsRead>>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<SprintsRead>("tickets.sprints", { projectId, versionId: version }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      () =>
        mine === latest.current &&
        setState((before) => (before.kind === "read" ? before : { kind: "failed" })),
    );
  }, [read, projectId, version]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}

/** `tickets.search` for what was typed, once the person stops typing; nothing for an empty search. */
function useSearch(version: string, query: string) {
  const host = useModuleHost();
  const { projectId } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read<SearchRead> | null>(null);
  const wanted = query.trim();
  useEffect(() => {
    if (!wanted) {
      setState(null);
      return;
    }
    let live = true;
    setState((before) => (before?.kind === "read" ? before : { kind: "loading" }));
    const timer = setTimeout(() => {
      read<SearchRead>("tickets.search", { projectId, versionId: version, query: wanted }).then(
        (data) => live && setState({ kind: "read", data }),
        () => live && setState({ kind: "failed" }),
      );
    }, SEARCH_DELAY);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [read, projectId, version, wanted]);
  return state;
}

const HEAD_ROW: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  justifyContent: "space-between",
  flexWrap: "wrap",
  gap: 16,
};
const SECTION: CSSProperties = { display: "flex", flexDirection: "column", gap: 10 };
const BOX: CSSProperties = {
  margin: 0,
  padding: 0,
  listStyle: "none",
  border: "1px solid var(--ko-border)",
  borderRadius: 14,
  overflow: "hidden",
};
/** The first line has no border above it: the box's own border stands there. */
const FIRST: CSSProperties = { borderBlockStart: 0, minBlockSize: 44 };
const LINE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  columnGap: 10,
  rowGap: 4,
  minBlockSize: 45,
  boxSizing: "border-box",
  padding: "6px 22px 6px 18px",
  borderBlockStart: "1px solid var(--ko-border)",
};
/** The number and the title sit a pixel lower than the row's centre puts them on the board. */
const LOWER: CSSProperties = { position: "relative", insetBlockStart: 1 };
const KEY: CSSProperties = {
  ...LOWER,
  inlineSize: 82,
  fontFamily: "var(--ko-font-mono)",
  fontSize: 13,
  color: "var(--ko-muted)",
};
const AVATAR: CSSProperties = {
  inlineSize: 24,
  blockSize: 24,
  fontSize: 10,
  flex: "none",
};
const TITLE: CSSProperties = {
  ...LOWER,
  flex: "1 1 200px",
  minInlineSize: 0,
  fontSize: 15,
  fontWeight: 600,
  ...ELLIPSIS,
};
const REASON: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 5,
  fontSize: 14,
  fontWeight: 600,
};
/** A sprint's row is 55 px high on the board: the progress cell, its line and its bar, sets it. */
const PROGRESS: CSSProperties = { display: "block", fontSize: 14, paddingBlock: 3.5 };
/** Why a ticket waits: a column of its own, drawn against the chevron at the row's end (board FinTickets). */
const REASON_CELL: CSSProperties = { flex: "0 1 265px", minInlineSize: 0 };
const TRACK: CSSProperties = {
  blockSize: 6,
  borderRadius: 3,
  background: "var(--ko-border)",
  overflow: "hidden",
  marginBlockStart: 4,
};

/** Why a ticket waits, in its colour and with its icon (board FinTickets). */
function reasonOf(m: Messages, reason: WaitingRow["reason"]) {
  switch (reason.kind) {
    case "defect":
      return {
        icon: "bug_report",
        color: "var(--ko-red-text)",
        label: m["tickets.waiting.defect"](),
      };
    case "review":
      return { icon: "rate_review", color: "var(--ko-text)", label: m["tickets.waiting.review"]() };
    case "blocked":
      return {
        icon: "block",
        color: "var(--ko-red-text)",
        label: m["tickets.waiting.blocked"]({ reason: reason.reason }),
      };
    default:
      return {
        icon: "difference",
        color: "var(--ko-amber-text)",
        label: m["tickets.waiting.drift"]({ pixels: reason.pixels }),
      };
  }
}

/**
 * `À regarder maintenant` (board FinTickets): the tickets that wait for a person, most urgent first, each with its
 * number, its person's avatar, its title and why. A row opens the ticket's page (KO-905).
 */
function WaitingList({
  rows,
  onTicket,
  m,
}: {
  rows: readonly WaitingRow[];
  onTicket(key: string): void;
  m: Messages;
}) {
  const title = m["tickets.waiting.title"]();
  return (
    <section aria-label={title} style={SECTION}>
      <h2 style={SECTION_TITLE}>{title}</h2>
      <ul style={BOX}>
        {rows.map((row, index) => {
          const reason = reasonOf(m, row.reason);
          const name = row.assignee?.name ?? null;
          return (
            // biome-ignore lint/a11y/useKeyWithClickEvents: the title's button opens the ticket from the keyboard; the rest is for the pointer.
            <li
              key={row.key}
              onClick={opensOn(() => onTicket(row.key))}
              style={{ ...(index === 0 ? { ...LINE, ...FIRST } : LINE), cursor: "pointer" }}
            >
              <span style={KEY}>{row.key}</span>
              {row.assignee ? (
                <span
                  aria-hidden="true"
                  className="ko-shell-avatar"
                  data-tone={avatarToneOf(name ?? row.assignee.id)}
                  style={AVATAR}
                >
                  {name ? initialsOf(name) : ""}
                </span>
              ) : (
                <span aria-hidden="true" style={AVATAR} />
              )}
              <button
                type="button"
                style={{ ...PLAIN_BUTTON, ...TITLE }}
                onClick={() => onTicket(row.key)}
              >
                {row.title}
                {name ? (
                  <span className="ko-visually-hidden">
                    {" · "}
                    {m["tickets.waiting.with"]({ name })}
                  </span>
                ) : null}
              </button>
              <span style={{ ...REASON, ...REASON_CELL, color: reason.color }}>
                <Icon name={reason.icon} size={18} />
                {reason.label}
              </span>
              <Icon
                name="chevron_right"
                size={20}
                directional
                style={{ color: "var(--ko-muted)" }}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** `Du 10 au 17 févr.`: the first day alone when both fall in the same month. */
export function datesOf(m: Messages, format: Formatter, sprint: Sprint): string {
  const sameMonth = sprint.startsOn.slice(0, 7) === sprint.endsOn.slice(0, 7);
  return m["tickets.sprintsTable.dates"]({
    from: format.calendarDate(
      sprint.startsOn,
      sameMonth ? { day: "numeric" } : { day: "numeric", month: "short" },
    ),
    to: format.calendarDate(sprint.endsOn, { day: "numeric", month: "short" }),
  });
}

function stateOf(m: Messages, state: Sprint["state"]) {
  if (state === "done") {
    return { label: m["tickets.sprintState.done"](), color: "var(--ko-green-text)" };
  }
  if (state === "upcoming") {
    return { label: m["tickets.sprintState.upcoming"](), color: "var(--ko-muted)" };
  }
  return { label: m["tickets.sprintState.inProgress"](), color: "var(--ko-text)" };
}

function sprintColumns(m: Messages, format: Formatter): TableColumn<Sprint>[] {
  return [
    {
      id: "sprint",
      header: <span>{m["tickets.sprintsTable.sprint"]()}</span>,
      width: "420px",
      cell: (sprint) => (
        <span style={{ fontSize: 15, fontWeight: 600, position: "relative", insetBlockStart: 1 }}>
          {m["tickets.sidebar.sprint"]({ number: sprint.number })}
        </span>
      ),
    },
    {
      id: "dates",
      header: <span>{m["tickets.sprintsTable.datesHeader"]()}</span>,
      width: "216px",
      cell: (sprint) => (
        <span style={{ fontSize: 14, ...CELL_MUTED }}>{datesOf(m, format, sprint)}</span>
      ),
    },
    {
      id: "progress",
      header: <span>{m["tickets.sprintsTable.progress"]()}</span>,
      width: "236px",
      cell: (sprint) => {
        const label = m["tickets.sprintsTable.done"]({ done: sprint.done, total: sprint.total });
        const complete = sprint.total > 0 && sprint.done === sprint.total;
        const share = sprint.total > 0 ? sprint.done / sprint.total : 0;
        return (
          <span style={{ ...PROGRESS, color: "var(--ko-muted)" }}>
            {label}
            <span
              role="progressbar"
              aria-label={label}
              aria-valuemin={0}
              aria-valuemax={sprint.total}
              aria-valuenow={sprint.done}
              style={{ ...TRACK, display: "block" }}
            >
              <span
                style={{
                  display: "block",
                  blockSize: "100%",
                  inlineSize: `${share * 100}%`,
                  borderRadius: 3,
                  background: complete ? "var(--ko-green)" : "var(--ko-ink)",
                }}
              />
            </span>
          </span>
        );
      },
    },
    {
      id: "state",
      header: <span>{m["tickets.sprintsTable.state"]()}</span>,
      cell: (sprint) => {
        const state = stateOf(m, sprint.state);
        return (
          <span style={{ fontSize: 14, fontWeight: 600, color: state.color }}>{state.label}</span>
        );
      },
    },
    {
      id: "open",
      header: <span className="ko-visually-hidden">{m["tickets.sprintsTable.open"]()}</span>,
      width: "50px",
      cell: () => <Icon name="chevron_right" size={20} directional className="ko-table__chevron" />,
    },
  ];
}

/**
 * The sprints' table (board FinTickets): each sprint with its dates, its tickets done out of all with a bar (green
 * once complete) and its state, 10 a page. A row opens the sprint's board (KO-904).
 */
function SprintsTable({
  sprints,
  version,
  onSprint,
  m,
}: {
  sprints: readonly Sprint[];
  version: string;
  onSprint(number: number): void;
  m: Messages;
}) {
  const format = useFormat();
  const [page, setPage] = useState(1);
  const view = paginate(sprints.length, page, PER_PAGE);
  const range = m["tickets.table.range"]({ from: view.from, to: view.to, total: view.total });
  const title = m["tickets.sprintsTable.title"]();
  return (
    <section aria-label={title} style={SECTION}>
      <h2 style={SECTION_TITLE}>{title}</h2>
      <Table<Sprint>
        className="ko-table--list ko-table--stack"
        label={m["tickets.sprintsTable.label"]({ version })}
        rows={sprints.slice(view.from - 1, view.to)}
        rowKey={(sprint) => String(sprint.number)}
        columns={sprintColumns(m, format)}
        onRowClick={(sprint) => onSprint(sprint.number)}
      />
      {sprints.length > PER_PAGE ? (
        <Pagination
          total={view.total}
          page={view.page}
          perPage={PER_PAGE}
          onPageChange={setPage}
          labels={{
            navigation: m["tickets.sprintsTable.pages"](),
            previous: m["tickets.table.previous"](),
            next: m["tickets.table.next"](),
            page: (number) => m["tickets.table.page"]({ page: number }),
          }}
          formatRange={(shown) => m["tickets.table.range"](shown)}
        />
      ) : (
        <p style={{ ...LEAD, fontSize: 14, fontVariantNumeric: "tabular-nums" }}>{range}</p>
      )}
    </section>
  );
}

const STATE_KEYS = {
  to_do: "tickets.state.toDo",
  in_progress: "tickets.state.inProgress",
  in_review: "tickets.state.inReview",
  done: "tickets.state.done",
} as const;

/** What the search found, as a list: each ticket's number, title, sprint and state (`Bloqué` when flagged). */
function SearchResults({
  state,
  query,
  onTicket,
  m,
}: {
  state: Read<SearchRead>;
  query: string;
  onTicket(key: string): void;
  m: Messages;
}) {
  if (state.kind === "loading")
    return <SkeletonList label={m["tickets.search.searching"]()} rows={3} />;
  if (state.kind === "failed") {
    return (
      <p role="alert" style={LEAD}>
        {m["tickets.search.failed"]()}
      </p>
    );
  }
  const { tickets, total } = state.data;
  const title = m["tickets.search.results"]({ count: total, query: query.trim() });
  return (
    <section aria-label={title} style={SECTION}>
      <h2 aria-live="polite" style={SECTION_TITLE}>
        {title}
      </h2>
      {tickets.length > 0 ? (
        <ul style={BOX}>
          {tickets.map((ticket, index) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: the title's button opens the ticket from the keyboard; the rest is for the pointer.
            <li
              key={ticket.key}
              onClick={opensOn(() => onTicket(ticket.key))}
              style={{ ...(index === 0 ? { ...LINE, ...FIRST } : LINE), cursor: "pointer" }}
            >
              <span style={KEY}>{ticket.key}</span>
              <button
                type="button"
                style={{ ...PLAIN_BUTTON, ...TITLE }}
                onClick={() => onTicket(ticket.key)}
              >
                {ticket.title}
              </button>
              <span style={{ ...CELL_MUTED, fontSize: 14 }}>
                {m["tickets.sidebar.sprint"]({ number: ticket.sprint })}
                {" · "}
                {m[STATE_KEYS[ticket.state]]()}
              </span>
              {ticket.blocked ? (
                <span style={{ ...REASON, color: "var(--ko-red-text)" }}>
                  {m["tickets.state.blocked"]()}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {total > tickets.length ? (
        <p style={LEAD}>{m["tickets.search.more"]({ count: tickets.length })}</p>
      ) : null}
    </section>
  );
}

/** `14 tickets en 2 sprints · 9 terminés · tirés de la version signée le 9 févr.` */
function leadOf(m: Messages, format: Formatter, data: SprintsRead): string {
  const counts = m["tickets.sprints.lead"]({
    tickets: data.tickets.total,
    sprints: data.sprints.length,
    done: data.tickets.done,
  });
  if (!data.signedAt) return counts;
  const date = format.date(data.signedAt, { day: "numeric", month: "short" });
  return `${counts} · ${m["tickets.sprints.signed"]({ date })}`;
}

/**
 * The Sprints page (KO-903, board FinTickets): `Tickets de v0.1.0` with its counts and when the version was signed, the
 * search (`/`, the tickets' numbers and titles, results as a list), `À regarder maintenant` (hidden when nothing
 * waits) and the sprints' table. Before the tickets exist it says so and opens the breakdown.
 */
export function SprintsPage({
  version,
  onBreakdown,
  onSprint,
  onTicket,
  m,
}: {
  version: string;
  onBreakdown(): void;
  onSprint(number: number): void;
  onTicket(key: string): void;
  m: Messages;
}) {
  const format = useFormat();
  const { state, reload } = useSprints(version);
  const [query, setQuery] = useState("");
  const search = useSearch(version, query);
  const title = <h1 style={H1}>{m["tickets.sprints.title"]({ version })}</h1>;
  if (state.kind !== "read") {
    return (
      <>
        <div style={HEAD_ROW}>{title}</div>
        {state.kind === "loading" ? (
          <SkeletonList label={m["tickets.load.loading"]()} rows={5} />
        ) : (
          <div role="alert" style={ALERT}>
            <span>{m["tickets.load.failed"]()}</span>
            <Button onClick={reload}>{m["tickets.load.retry"]()}</Button>
          </div>
        )}
      </>
    );
  }
  const data = state.data;
  if (data.sprints.length === 0) {
    return (
      <div style={CENTER}>
        <h1 style={NOTICE_TITLE}>{m["tickets.sprints.empty"]()}</h1>
        <p style={{ ...LEAD, maxInlineSize: 420 }}>{m["tickets.sprints.emptyLead"]({ version })}</p>
        <Button variant="primary" onClick={onBreakdown}>
          {m["tickets.sprints.openBreakdown"]()}
        </Button>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={HEAD_ROW}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minInlineSize: 0 }}>
          {title}
          <p style={LEAD}>{leadOf(m, format, data)}</p>
        </div>
        <div style={{ inlineSize: 276, maxInlineSize: "100%", marginBlockStart: 13 }}>
          <SearchField
            value={query}
            onChange={setQuery}
            label={m["tickets.search.label"]()}
            placeholder={m["tickets.search.placeholder"]()}
            clearLabel={m["tickets.search.clear"]()}
          />
        </div>
      </div>
      {search ? (
        <SearchResults state={search} query={query} onTicket={onTicket} m={m} />
      ) : (
        <>
          {data.waiting.length > 0 ? (
            <WaitingList rows={data.waiting} onTicket={onTicket} m={m} />
          ) : null}
          <SprintsTable sprints={data.sprints} version={version} onSprint={onSprint} m={m} />
        </>
      )}
    </div>
  );
}
