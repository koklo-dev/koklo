import type { bindMessages } from "@koklo/kit";
import { readOf, useModuleHost, useShell } from "@koklo/shell";
import {
  Button,
  ConfirmDialog,
  IconButton,
  Modal,
  ReasonDialog,
  SearchField,
  Segmented,
  SkeletonList,
  useFormat,
} from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BLOCKED_REASON_MAX, moveTicket } from "../../domain/board.ts";
import { searchTickets } from "../../domain/sprints.ts";
import type { TicketState } from "../../domain/tickets.ts";
import type { ticketsMessages } from "../../messages.ts";
import type { BoardTicketRead, SprintRead } from "../../operations/board.ts";
import { SprintColumns, SprintList } from "./sprint-board.tsx";
import type { TicketActions } from "./sprint-card.tsx";
import { datesOf } from "./sprints.tsx";
import { ALERT, CENTER, H1, LEAD, NOTICE_TITLE } from "./styles.ts";

type Messages = ReturnType<typeof bindMessages<typeof ticketsMessages>>;

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly data: SprintRead };

/** `tickets.sprint` for the sprint shown, read again when something changed (KO-1280). */
function useSprint(version: string, number: number) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<SprintRead>("tickets.sprint", { projectId, versionId: version, sprint: number }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      () =>
        mine === latest.current &&
        setState((before) => (before.kind === "read" ? before : { kind: "failed" })),
    );
  }, [read, projectId, version, number]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, setState, reload };
}

/** How the person sees a sprint: in columns or as a list. */
export type SprintView = "columns" | "list";

/** Where the choice is kept in the browser, until the API keeps a person's display choices. */
export const VIEW_KEY = "koklo.tickets.sprintView";

function storedView(): SprintView {
  try {
    return globalThis.localStorage?.getItem(VIEW_KEY) === "list" ? "list" : "columns";
  } catch {
    return "columns";
  }
}

/** `Colonnes` or `Liste`, kept for the next opening. */
function useView() {
  const [view, setView] = useState<SprintView>(storedView);
  const choose = useCallback((next: SprintView) => {
    setView(next);
    try {
      globalThis.localStorage?.setItem(VIEW_KEY, next);
    } catch {
      // Storage full or refused: the choice lasts as long as the window.
    }
  }, []);
  return [view, choose] as const;
}

/** A question the page asks about a ticket: its blocker, done with its pull request open, its sprint, its person. */
type Asking =
  | { readonly kind: "block"; readonly ticket: BoardTicketRead }
  | { readonly kind: "done"; readonly ticket: BoardTicketRead; readonly position?: number }
  | { readonly kind: "sprint"; readonly ticket: BoardTicketRead }
  | { readonly kind: "person"; readonly ticket: BoardTicketRead };

const HEAD_ROW: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 14,
};
const TOOLS: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 14,
  marginInlineStart: "auto",
};

/** A short list to pick one from (a sprint, a person): the current one marked. */
function PickDialog({
  title,
  options,
  current,
  onPick,
  onClose,
  m,
}: {
  title: string;
  options: readonly { id: string; label: string }[];
  current: string;
  onPick(id: string): void;
  onClose(): void;
  m: Messages;
}) {
  const { layer } = useShell();
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      closeLabel={m["tickets.action.close"]()}
      width={420}
      container={layer}
    >
      <ul
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 4,
          margin: 0,
          padding: 0,
          listStyle: "none",
        }}
      >
        {options.map((option) => (
          <li key={option.id}>
            <Button
              variant={option.id === current ? "secondary" : "quiet"}
              aria-pressed={option.id === current}
              onClick={() => {
                onClose();
                if (option.id !== current) onPick(option.id);
              }}
              style={{ inlineSize: "100%", justifyContent: "flex-start" }}
            >
              {option.label}
            </Button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/**
 * A sprint's page (KO-904, boards FinTicketsSprint, FinTicketsListe, FinTicketsSombre): the back button, `Sprint 2`,
 * its days and its tickets done, `Colonnes` / `Liste` (kept for the next opening) and the search over its tickets. A
 * ticket moves by dragging its card or from its menu, is given to a person, flagged blocked with a reason (120
 * characters) or cleared; moving it to `Terminé` while its pull request is open asks first. What the person changes
 * shows at once, and every open window reads it again (`tickets.changed`).
 */
export function SprintPage({
  version,
  number,
  onBack,
  onTicket,
  m,
}: {
  version: string;
  number: number;
  onBack(): void;
  onTicket(key: string): void;
  m: Messages;
}) {
  const format = useFormat();
  const host = useModuleHost();
  const { layer } = useShell();
  const { projectId, call, changed, proposalErrorText } = host;
  const { state, setState, reload } = useSprint(version, number);
  const [view, setView] = useView();
  const [query, setQuery] = useState("");
  const [asking, setAsking] = useState<Asking | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  /** Draws the change at once, writes it, then every window reads again; a refusal reads the sprint again. */
  const write = useCallback(
    (
      operation: string,
      input: Record<string, unknown>,
      draw?: (data: SprintRead) => SprintRead,
    ) => {
      setFailure(null);
      if (draw) {
        setState((before) =>
          before.kind === "read" ? { kind: "read", data: draw(before.data) } : before,
        );
      }
      call(operation, { projectId, ...input }).then(
        () => changed?.(),
        (error: unknown) => {
          setFailure(proposalErrorText(error) ?? m["tickets.action.failed"]());
          reload();
        },
      );
    },
    [call, changed, projectId, proposalErrorText, reload, setState, m],
  );

  const move = useCallback(
    (ticket: BoardTicketRead, to: { state?: TicketState; position?: number; sprint?: number }) => {
      write("tickets.move", { ticket: ticket.key, ...to }, (data) => {
        const placed = moveTicket(
          data.tickets.map((row) => ({ ...row, sprint: number })),
          ticket.number,
          to,
        );
        return {
          ...data,
          tickets: placed
            .filter((row) => row.sprint === number)
            .map(({ sprint: _sprint, ...row }) => row),
        };
      });
    },
    [write, number],
  );

  /** Moving to `Terminé` while the pull request is open asks first. */
  const place = useCallback(
    (ticket: BoardTicketRead, to: TicketState, position?: number) => {
      if (to === "done" && ticket.state !== "done" && ticket.pullRequest) {
        setAsking({ kind: "done", ticket, ...(position === undefined ? {} : { position }) });
        return;
      }
      move(ticket, { state: to, ...(position === undefined ? {} : { position }) });
    },
    [move],
  );

  const actions: TicketActions = useMemo(
    () => ({
      open: (ticket) => onTicket(ticket.key),
      move: (ticket, to) => place(ticket, to),
      pickSprint: (ticket) => setAsking({ kind: "sprint", ticket }),
      pickPerson: (ticket) => setAsking({ kind: "person", ticket }),
      block: (ticket) => setAsking({ kind: "block", ticket }),
      unblock: (ticket) =>
        write("tickets.unblock", { ticket: ticket.key }, (data) => ({
          ...data,
          tickets: data.tickets.map((row) =>
            row.number === ticket.number ? { ...row, blockedReason: null } : row,
          ),
        })),
    }),
    [place, write, onTicket],
  );

  const title = <h1 style={H1}>{m["tickets.sidebar.sprint"]({ number })}</h1>;
  const back = (
    <IconButton
      icon="chevron_left"
      directional
      variant="outline"
      label={m["tickets.sprint.back"]()}
      onClick={onBack}
    />
  );
  if (state.kind !== "read") {
    return (
      <>
        <div style={HEAD_ROW}>
          {back}
          {title}
        </div>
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
  const sprint = data.sprint;
  if (!sprint) {
    return (
      <div style={CENTER}>
        <h1 style={NOTICE_TITLE}>{m["tickets.sprint.notFound"]()}</h1>
        <p style={{ ...LEAD, maxInlineSize: 420 }}>
          {m["tickets.sprint.notFoundLead"]({ version, number })}
        </p>
        <Button variant="primary" onClick={onBack}>
          {m["tickets.sprint.back"]()}
        </Button>
      </div>
    );
  }
  const wanted = query.trim();
  const shown = wanted ? searchTickets(data.tickets, wanted) : data.tickets;
  const lead = `${datesOf(m, format, sprint)} · ${m["tickets.sprintsTable.done"]({ done: sprint.done, total: sprint.total })}`;
  const ticket = asking?.ticket;
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 17 }}>
      <div style={HEAD_ROW}>
        {back}
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minInlineSize: 0 }}>
          {title}
          <p style={LEAD}>{lead}</p>
        </div>
        <div style={TOOLS}>
          <Segmented
            className="ko-segmented--spaced"
            label={m["tickets.sprint.view"]()}
            value={view}
            onValueChange={(value) => setView(value === "list" ? "list" : "columns")}
            options={[
              { value: "columns", label: m["tickets.sprint.columns"]() },
              { value: "list", label: m["tickets.sprint.list"]() },
            ]}
          />
          <div style={{ inlineSize: 276, maxInlineSize: "100%" }}>
            <SearchField
              value={query}
              onChange={setQuery}
              label={m["tickets.search.label"]()}
              placeholder={m["tickets.search.placeholder"]()}
              clearLabel={m["tickets.search.clear"]()}
            />
          </div>
        </div>
      </div>
      {failure ? (
        <p role="alert" style={{ ...LEAD, color: "var(--ko-red-text)" }}>
          {failure}
        </p>
      ) : null}
      {data.canManage ? null : (
        <p style={{ ...LEAD, fontSize: 14 }}>{m["tickets.sprint.readOnly"]()}</p>
      )}
      {wanted ? (
        <p aria-live="polite" style={{ ...LEAD, fontSize: 14 }}>
          {m["tickets.sprint.found"]({ count: shown.length, query: wanted })}
        </p>
      ) : null}
      {data.tickets.length === 0 ? (
        <div style={CENTER}>
          <h2 style={NOTICE_TITLE}>{m["tickets.sprint.empty"]()}</h2>
          <p style={{ ...LEAD, maxInlineSize: 420 }}>{m["tickets.sprint.emptyLead"]()}</p>
        </div>
      ) : view === "columns" ? (
        <SprintColumns
          tickets={shown}
          actions={actions}
          sprints={data.sprints.length}
          canManage={data.canManage}
          onDrop={(dropped, to, position) => place(dropped, to, position)}
          m={m}
        />
      ) : (
        <SprintList
          tickets={shown}
          version={version}
          number={number}
          onTicket={(ticket) => onTicket(ticket.key)}
          m={m}
        />
      )}
      {asking?.kind === "block" && ticket ? (
        <ReasonDialog
          open
          onOpenChange={(open) => !open && setAsking(null)}
          title={m["tickets.block.title"]({ key: ticket.key })}
          label={m["tickets.block.label"]()}
          maxLength={BLOCKED_REASON_MAX}
          confirmLabel={m["tickets.block.confirm"]()}
          cancelLabel={m["tickets.action.cancel"]()}
          closeLabel={m["tickets.action.close"]()}
          container={layer}
          failed={(error) => proposalErrorText(error) ?? m["tickets.action.failed"]()}
          onConfirm={(reason) =>
            call("tickets.block", { projectId, ticket: ticket.key, reason }).then(() => {
              setState((before) =>
                before.kind === "read"
                  ? {
                      kind: "read",
                      data: {
                        ...before.data,
                        tickets: before.data.tickets.map((row) =>
                          row.number === ticket.number ? { ...row, blockedReason: reason } : row,
                        ),
                      },
                    }
                  : before,
              );
              changed?.();
            })
          }
        />
      ) : null}
      {asking?.kind === "done" && ticket?.pullRequest ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAsking(null)}
          title={m["tickets.done.title"]({ key: ticket.key })}
          description={m["tickets.done.lead"]({ number: ticket.pullRequest.number })}
          confirmLabel={m["tickets.action.done"]()}
          cancelLabel={m["tickets.action.cancel"]()}
          container={layer}
          onConfirm={() => {
            setAsking(null);
            move(ticket, {
              state: "done",
              ...(asking.position === undefined ? {} : { position: asking.position }),
            });
          }}
        />
      ) : null}
      {asking?.kind === "sprint" && ticket ? (
        <PickDialog
          title={m["tickets.sprintPick.title"]({ key: ticket.key })}
          options={data.sprints.map((other) => ({
            id: String(other),
            label: m["tickets.sidebar.sprint"]({ number: other }),
          }))}
          current={String(number)}
          onPick={(id) => move(ticket, { sprint: Number(id) })}
          onClose={() => setAsking(null)}
          m={m}
        />
      ) : null}
      {asking?.kind === "person" && ticket ? (
        <PickDialog
          title={m["tickets.assignPick.title"]({ key: ticket.key })}
          options={[
            { id: "", label: m["tickets.assignPick.nobody"]() },
            ...data.people.map((person) => ({ id: person.id, label: person.name })),
          ]}
          current={ticket.assignee?.id ?? ""}
          onPick={(id) => {
            const person = data.people.find((candidate) => candidate.id === id);
            write("tickets.assign", { ticket: ticket.key, assigneeId: id || null }, (before) => ({
              ...before,
              tickets: before.tickets.map((row) =>
                row.number === ticket.number
                  ? { ...row, assignee: person ? { id: person.id, name: person.name } : null }
                  : row,
              ),
            }));
          }}
          onClose={() => setAsking(null)}
          m={m}
        />
      ) : null}
    </div>
  );
}
