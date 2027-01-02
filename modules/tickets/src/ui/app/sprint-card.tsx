import type { bindMessages } from "@koklo/kit";
import { avatarToneOf, initialsOf } from "@koklo/shell";
import { Badge, type BadgeTone, Icon, IconButton, Menu, type MenuLine } from "@koklo/ui";
import type { CSSProperties, DragEvent } from "react";
import type { TicketState } from "../../domain/tickets.ts";
import type { ticketsMessages } from "../../messages.ts";
import type { BoardTicketRead } from "../../operations/board.ts";
import { opensOn, PLAIN_BUTTON } from "./styles.ts";

type Messages = ReturnType<typeof bindMessages<typeof ticketsMessages>>;

/** What a person can do to a ticket from its card's menu (or the list's row). */
export interface TicketActions {
  /** Opens the ticket's page (KO-905). */
  open(ticket: BoardTicketRead): void;
  move(ticket: BoardTicketRead, state: TicketState): void;
  pickSprint(ticket: BoardTicketRead): void;
  pickPerson(ticket: BoardTicketRead): void;
  block(ticket: BoardTicketRead): void;
  unblock(ticket: BoardTicketRead): void;
}

/** A state's words (`À faire`…) and its chip's tone in the list (board FinTicketsListe). */
export const STATE_WORDS = {
  to_do: { key: "tickets.state.toDo", tone: "neutral" },
  in_progress: { key: "tickets.state.inProgress", tone: "info" },
  in_review: { key: "tickets.state.inReview", tone: "changed" },
  done: { key: "tickets.state.done", tone: "new" },
} as const satisfies Record<TicketState, { key: keyof Messages; tone: BadgeTone }>;

const ACTION_WORDS = {
  to_do: "tickets.action.toDo",
  in_progress: "tickets.action.inProgress",
  in_review: "tickets.action.inReview",
  done: "tickets.action.done",
} as const satisfies Record<TicketState, keyof Messages>;

/** The chip of a ticket's state: `Terminé` green, `À relire` yellow, `En cours` blue, `À faire` grey. */
export function StateChip({ state, m }: { state: TicketState; m: Messages }) {
  const words = STATE_WORDS[state];
  return <Badge tone={words.tone}>{m[words.key]()}</Badge>;
}

/** `2 fonctionnalités · S-06 Paiement de l’acompte`. */
export function detailOf(m: Messages, ticket: BoardTicketRead): string {
  const features = m["tickets.table.features"]({ count: ticket.features });
  if (!ticket.screen) return `${features} · ${m["tickets.table.noScreen"]()}`;
  const screen = ticket.screen.title
    ? m["tickets.card.screen"]({ id: ticket.screen.id, title: ticket.screen.title })
    : ticket.screen.id;
  return `${features} · ${screen}`;
}

const AVATAR: CSSProperties = { inlineSize: 24, blockSize: 24, fontSize: 11, flex: "none" };

/** The person's avatar, in her tone; blank for a former member, nothing when nobody holds the ticket. */
export function Avatar({ person }: { person: BoardTicketRead["assignee"] }) {
  if (!person) return null;
  return (
    <span
      aria-hidden="true"
      className="ko-shell-avatar"
      data-tone={avatarToneOf(person.name ?? person.id)}
      style={AVATAR}
    >
      {person.name ? initialsOf(person.name) : ""}
    </span>
  );
}

/** The menu's lines: the three other columns, then the sprint, the person and the blocker. */
export function menuOf(
  m: Messages,
  ticket: BoardTicketRead,
  actions: TicketActions,
  sprints: number,
): MenuLine[] {
  const states = (["in_progress", "in_review", "to_do", "done"] as const).filter(
    (state) => state !== ticket.state,
  );
  return [
    ...states.map((state) => ({
      id: state,
      label: m[ACTION_WORDS[state]](),
      onSelect: () => actions.move(ticket, state),
    })),
    { kind: "separator" as const, id: "moves" },
    ...(sprints > 1
      ? [
          {
            id: "sprint",
            label: m["tickets.action.sprint"](),
            onSelect: () => actions.pickSprint(ticket),
          },
        ]
      : []),
    {
      id: "assign",
      label: m["tickets.action.assign"](),
      onSelect: () => actions.pickPerson(ticket),
    },
    ticket.blockedReason
      ? {
          id: "unblock",
          label: m["tickets.action.unblock"](),
          onSelect: () => actions.unblock(ticket),
        }
      : {
          id: "block",
          label: m["tickets.action.block"](),
          onSelect: () => actions.block(ticket),
        },
  ];
}

/** The board's card is 5 px narrower than a quarter of the wider window: its texts wrap where the board wraps them. */
const MEASURE: CSSProperties = { paddingInlineEnd: 5 };
const CARD: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 7,
  boxSizing: "border-box",
  padding: "11px 12px 12px",
  border: "1px solid var(--ko-border)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  boxShadow: "0 1px 2px rgb(22 20 31 / 5%)",
};
const TOP: CSSProperties = { display: "flex", alignItems: "center", gap: 8, blockSize: 24 };
const KEY: CSSProperties = {
  flex: 1,
  fontFamily: "var(--ko-font-mono)",
  fontSize: 12,
  color: "var(--ko-muted)",
};
const TITLE: CSSProperties = {
  ...MEASURE,
  margin: "1px 0 0",
  fontSize: 15,
  fontWeight: 600,
  lineHeight: "19.5px",
  overflowWrap: "anywhere",
};
const DETAIL: CSSProperties = {
  ...MEASURE,
  margin: "1px 0 0",
  fontSize: 13,
  lineHeight: "17.5px",
  color: "var(--ko-muted)",
};
const LINE: CSSProperties = {
  ...MEASURE,
  display: "flex",
  alignItems: "center",
  gap: 5,
  margin: "1px 0",
  fontSize: 13,
  fontWeight: 600,
  lineHeight: "16px",
};

/**
 * A ticket's card (board FinTicketsSprint): its number, the robot when an agent works on it, its person's avatar, its
 * title, its features and screen, and when it is blocked or drifts, why (red, orange). Dragged to move it where the
 * person may; its menu (shown on hover or focus) does the same from the keyboard. A click on it, or its title's button,
 * opens the ticket's page (KO-905).
 */
export function TicketCard({
  ticket,
  actions,
  sprints,
  canManage,
  dragging,
  onDragStart,
  onDragEnd,
  m,
}: {
  ticket: BoardTicketRead;
  actions: TicketActions;
  sprints: number;
  canManage: boolean;
  dragging: boolean;
  onDragStart(event: DragEvent<HTMLElement>): void;
  onDragEnd(): void;
  m: Messages;
}) {
  const name = ticket.assignee?.name ?? null;
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the title's button opens the ticket from the keyboard; the rest is for the pointer.
    <li
      data-ticket={ticket.number}
      className="ko-reveal-row"
      draggable={canManage}
      onDragStart={canManage ? onDragStart : undefined}
      onDragEnd={canManage ? onDragEnd : undefined}
      onClick={opensOn(() => actions.open(ticket))}
      style={{
        ...CARD,
        ...(dragging ? { opacity: 0.5 } : {}),
        cursor: canManage ? "grab" : "pointer",
      }}
    >
      <div style={TOP}>
        <span style={KEY}>{ticket.key}</span>
        {canManage ? (
          <span className="ko-reveal" style={{ marginBlock: -4 }}>
            <Menu
              align="end"
              trigger={
                <IconButton
                  icon="more_horiz"
                  size="sm"
                  label={m["tickets.card.menu"]({ key: ticket.key })}
                />
              }
              entries={menuOf(m, ticket, actions, sprints)}
            />
          </span>
        ) : null}
        {ticket.agent ? (
          <>
            <Icon name="smart_toy" size={16} style={{ color: "var(--ko-koklo-text)" }} />
            <span className="ko-visually-hidden">{m["tickets.card.agent"]()}</span>
          </>
        ) : null}
        <Avatar person={ticket.assignee} />
      </div>
      <h3 style={TITLE}>
        <button type="button" style={PLAIN_BUTTON} onClick={() => actions.open(ticket)}>
          {ticket.title}
          {name ? (
            <span className="ko-visually-hidden">
              {" · "}
              {m["tickets.waiting.with"]({ name })}
            </span>
          ) : null}
        </button>
      </h3>
      <p style={DETAIL}>{detailOf(m, ticket)}</p>
      {ticket.defect ? (
        <p
          style={{
            ...LINE,
            color: ticket.defect === "blocking" ? "var(--ko-red-text)" : "var(--ko-muted)",
          }}
        >
          <Icon name="bug_report" size={17} style={{ flex: "none" }} />
          {m["tickets.card.defect"]()}
        </p>
      ) : null}
      {ticket.blockedReason ? (
        <p style={{ ...LINE, color: "var(--ko-red-text)" }}>
          <Icon name="block" size={17} style={{ flex: "none" }} />
          {m["tickets.waiting.blocked"]({ reason: ticket.blockedReason })}
        </p>
      ) : null}
      {ticket.drift !== null ? (
        <p style={{ ...LINE, color: "var(--ko-amber-text)" }}>
          <Icon name="difference" size={17} style={{ flex: "none" }} />
          {m["tickets.waiting.drift"]({ pixels: ticket.drift })}
        </p>
      ) : null}
    </li>
  );
}
