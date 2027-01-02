import type { bindMessages } from "@koklo/kit";
import { Icon, Pagination, paginate, Segmented, Table, type TableColumn } from "@koklo/ui";
import {
  type CSSProperties,
  type DragEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { columnOf } from "../../domain/board.ts";
import { TICKET_STATES, type TicketState } from "../../domain/tickets.ts";
import type { ticketsMessages } from "../../messages.ts";
import type { BoardTicketRead } from "../../operations/board.ts";
import {
  Avatar,
  detailOf,
  STATE_WORDS,
  StateChip,
  type TicketActions,
  TicketCard,
} from "./sprint-card.tsx";
import { ELLIPSIS } from "./styles.ts";

type Messages = ReturnType<typeof bindMessages<typeof ticketsMessages>>;

/** Narrower than this, the board shows one column at a time with a picker (a phone, a narrow window). */
const NARROW = 620;

/** Whether the element is narrower than a phone's board. */
function useNarrow() {
  const ref = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setNarrow(entry.contentRect.width < NARROW);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, narrow };
}

const BOARD: CSSProperties = {
  flex: 1,
  display: "grid",
  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
  gap: 12,
  minBlockSize: 240,
};
const COLUMN: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  minInlineSize: 0,
  boxSizing: "border-box",
  padding: "0 10px 10px",
  borderRadius: 16,
  background: "var(--ko-sunken)",
};
const COLUMN_HEAD: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  margin: 0,
  boxSizing: "border-box",
  blockSize: 43,
  paddingInline: 6,
  fontSize: 14,
  fontWeight: 600,
};
const CARDS: CSSProperties = {
  flex: 1,
  display: "flex",
  flexDirection: "column",
  gap: 9,
  margin: 0,
  padding: 0,
  listStyle: "none",
};
const DROP: CSSProperties = {
  blockSize: 3,
  marginBlock: -6,
  borderRadius: 2,
  background: "var(--ko-ring)",
};
const EMPTY: CSSProperties = {
  margin: 0,
  padding: "16px 6px",
  fontSize: 14,
  color: "var(--ko-muted)",
};

/** Where a dragged card would land: a column and its place among the other cards. */
interface Drop {
  readonly state: TicketState;
  readonly index: number;
}

/** The place among the column's other cards above which the pointer stands. */
function indexAt(list: HTMLElement, clientY: number, dragged: number): number {
  const cards = [...list.querySelectorAll<HTMLElement>("[data-ticket]")].filter(
    (card) => Number(card.dataset.ticket) !== dragged,
  );
  const below = cards.findIndex((card) => {
    const box = card.getBoundingClientRect();
    return clientY < box.top + box.height / 2;
  });
  return below === -1 ? cards.length : below;
}

/**
 * `Colonnes` (boards FinTicketsSprint, FinTicketsSombre): the four columns with their counts and their cards in order.
 * A card is dragged between and inside the columns where the person moves tickets; narrow, one column at a time.
 */
export function SprintColumns({
  tickets,
  actions,
  sprints,
  canManage,
  onDrop,
  m,
}: {
  tickets: readonly BoardTicketRead[];
  actions: TicketActions;
  sprints: number;
  canManage: boolean;
  onDrop(ticket: BoardTicketRead, state: TicketState, position: number): void;
  m: Messages;
}) {
  const { ref, narrow } = useNarrow();
  const [shown, setShown] = useState<TicketState>("to_do");
  const [dragged, setDragged] = useState<number | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const placed = tickets.map((ticket) => ({ ...ticket, sprint: 0 }));
  const columns = TICKET_STATES.map((state) => ({ state, cards: columnOf(placed, 0, state) }));
  const words = (state: TicketState) => m[STATE_WORDS[state].key]();
  const end = () => {
    setDragged(null);
    setDrop(null);
  };
  const over = (state: TicketState) => (event: DragEvent<HTMLElement>) => {
    if (dragged === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const index = indexAt(event.currentTarget, event.clientY, dragged);
    if (drop?.state !== state || drop.index !== index) setDrop({ state, index });
  };
  const dropped = (state: TicketState) => (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    const ticket = tickets.find((candidate) => candidate.number === dragged);
    const index = dragged === null ? 0 : indexAt(event.currentTarget, event.clientY, dragged);
    end();
    if (ticket) onDrop(ticket, state, index);
  };
  return (
    <div
      ref={ref}
      style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12, marginBlockEnd: 8 }}
    >
      {narrow ? (
        <Segmented
          label={m["tickets.column.pick"]()}
          value={shown}
          onValueChange={(value) => setShown(value as TicketState)}
          options={columns.map((column) => ({
            value: column.state,
            label: `${words(column.state)} ${column.cards.length}`,
          }))}
        />
      ) : null}
      <div style={narrow ? { ...BOARD, gridTemplateColumns: "minmax(0, 1fr)" } : BOARD}>
        {columns
          .filter((column) => !narrow || column.state === shown)
          .map((column) => {
            const label = m["tickets.column.label"]({
              state: words(column.state),
              count: column.cards.length,
            });
            const others = column.cards.filter((card) => card.number !== dragged);
            return (
              <section key={column.state} aria-label={label} style={COLUMN}>
                <h2 style={COLUMN_HEAD}>
                  {words(column.state)}
                  <span style={{ fontWeight: 400, color: "var(--ko-muted)" }}>
                    {column.cards.length}
                  </span>
                </h2>
                <ul
                  style={CARDS}
                  onDragOver={canManage ? over(column.state) : undefined}
                  onDrop={canManage ? dropped(column.state) : undefined}
                >
                  {column.cards.map((ticket) => (
                    <CardWithDrop
                      key={ticket.key}
                      before={
                        drop?.state === column.state && others[drop.index]?.number === ticket.number
                      }
                    >
                      <TicketCard
                        ticket={ticket}
                        actions={actions}
                        sprints={sprints}
                        canManage={canManage}
                        dragging={dragged === ticket.number}
                        onDragStart={(event) => {
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", ticket.key);
                          setDragged(ticket.number);
                        }}
                        onDragEnd={end}
                        m={m}
                      />
                    </CardWithDrop>
                  ))}
                  {drop?.state === column.state && drop.index >= others.length ? (
                    <li aria-hidden="true" style={DROP} />
                  ) : null}
                  {column.cards.length === 0 ? (
                    <li style={EMPTY}>{m["tickets.column.empty"]()}</li>
                  ) : null}
                </ul>
              </section>
            );
          })}
      </div>
    </div>
  );
}

/** A card, with the line where a dragged card would land drawn above it. */
function CardWithDrop({ before, children }: { before: boolean; children: ReactNode }) {
  return (
    <>
      {before ? <li aria-hidden="true" style={DROP} /> : null}
      {children}
    </>
  );
}

/** 10 tickets a page in the list (`1–7 sur 7`). */
const PER_PAGE = 10;

const CELL_TEXT: CSSProperties = { fontSize: 14 };
/** The short cells sit a pixel or two lower than the row's middle on board FinTicketsListe. */
const LOWER = (pixels: number): CSSProperties => ({
  position: "relative",
  insetBlockStart: pixels,
});
/** A row is 58 px high on board FinTicketsListe: the ticket's title and, a little closer under it, its detail. */
const TICKET_CELL: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  minInlineSize: 0,
  padding: "0.82px 0 1.82px",
};
const TICKET_DETAIL: CSSProperties = {
  marginBlockStart: -1,
  fontSize: 14,
  lineHeight: "17px",
  color: "var(--ko-muted)",
  ...ELLIPSIS,
};

function listColumns(m: Messages, version: string): TableColumn<BoardTicketRead>[] {
  return [
    {
      id: "number",
      header: <span>{m["tickets.table.number"]()}</span>,
      width: "102px",
      cell: (ticket) => (
        <span style={{ fontFamily: "var(--ko-font-mono)", fontSize: 13, color: "var(--ko-muted)" }}>
          {ticket.key}
        </span>
      ),
    },
    {
      id: "ticket",
      header: <span>{m["tickets.table.ticket"]()}</span>,
      cell: (ticket) => (
        <span style={TICKET_CELL}>
          <span style={{ fontSize: 15, fontWeight: 600, lineHeight: "22.5px", ...ELLIPSIS }}>
            {ticket.title}
          </span>
          <span style={TICKET_DETAIL}>{detailOf(m, ticket)}</span>
        </span>
      ),
    },
    {
      id: "person",
      header: <span>{m["tickets.list.person"]()}</span>,
      width: "136px",
      cell: (ticket) => (
        <span style={{ display: "flex", alignItems: "center", gap: 8, ...CELL_TEXT, ...LOWER(2) }}>
          <Avatar person={ticket.assignee} />
          <span style={ELLIPSIS}>{ticket.assignee?.name?.split(" ")[0] ?? ""}</span>
        </span>
      ),
    },
    {
      id: "version",
      header: <span>{m["tickets.table.version"]()}</span>,
      width: "92px",
      cell: () => (
        <span style={{ ...CELL_TEXT, color: "var(--ko-muted)", ...LOWER(1) }}>
          {m["tickets.table.versionCell"]({ version })}
        </span>
      ),
    },
    {
      id: "state",
      header: <span>{m["tickets.list.state"]()}</span>,
      width: "126px",
      cell: (ticket) => (
        <span style={{ display: "flex", alignItems: "center", gap: 6, ...LOWER(2) }}>
          <StateChip state={ticket.state} m={m} />
          {ticket.blockedReason ? (
            <span className="ko-visually-hidden">
              {m["tickets.waiting.blocked"]({ reason: ticket.blockedReason })}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      id: "open",
      header: <span className="ko-visually-hidden">{m["tickets.sprintsTable.open"]()}</span>,
      width: "50px",
      cell: () => (
        <Icon
          name="chevron_right"
          size={20}
          directional
          className="ko-table__chevron"
          style={LOWER(1)}
        />
      ),
    },
  ];
}

/**
 * `Liste` (board FinTicketsListe): the sprint's tickets by number, with their person, version and state chip, 10 a
 * page. A row opens the ticket's page (KO-905).
 */
export function SprintList({
  tickets,
  version,
  number,
  onTicket,
  m,
}: {
  tickets: readonly BoardTicketRead[];
  version: string;
  number: number;
  onTicket(ticket: BoardTicketRead): void;
  m: Messages;
}) {
  const [page, setPage] = useState(1);
  const rows = [...tickets].sort((a, b) => a.number - b.number);
  const view = paginate(rows.length, page, PER_PAGE);
  // The board draws the list a pixel higher than the columns, and its pager further below it.
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 17, marginBlockStart: -1 }}>
      <Table<BoardTicketRead>
        className="ko-table--list ko-table--stack"
        label={m["tickets.list.label"]({ number })}
        rows={rows.slice(view.from - 1, view.to)}
        rowKey={(ticket) => ticket.key}
        columns={listColumns(m, version)}
        onRowClick={onTicket}
      />
      <Pagination
        total={view.total}
        page={view.page}
        perPage={PER_PAGE}
        onPageChange={setPage}
        labels={{
          navigation: m["tickets.list.pages"](),
          previous: m["tickets.table.previous"](),
          next: m["tickets.table.next"](),
          page: (page) => m["tickets.table.page"]({ page }),
        }}
        formatRange={(range) => m["tickets.table.range"](range)}
      />
    </div>
  );
}
