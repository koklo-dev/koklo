/**
 * Pure rules of a sprint's board (sprint 9, KO-904): the order of a column and where a ticket lands when it moves
 * between or inside columns, or to another sprint. A ticket keeps its blocked flag wherever it goes. The operations
 * write what changed, the window draws it before the server answers.
 */
import { TICKET_STATES, type TicketState } from "./tickets.ts";

/** A ticket as far as the board places it. */
export interface PlacedTicket {
  readonly number: number;
  readonly sprint: number;
  readonly state: TicketState;
  readonly position: number;
}

/** Where a ticket goes: a column, a place in it (from 0; past the end, or absent, at the end) and a sprint. */
export interface Destination {
  readonly state?: TicketState;
  readonly position?: number;
  readonly sprint?: number;
}

/** A column's order: by position, then by number (two tickets created at the same place keep their numbers' order). */
export const byPlace = (a: PlacedTicket, b: PlacedTicket): number =>
  a.position - b.position || a.number - b.number;

/** The tickets of one sprint's column, in order. */
export function columnOf<Ticket extends PlacedTicket>(
  tickets: readonly Ticket[],
  sprint: number,
  state: TicketState,
): Ticket[] {
  return tickets
    .filter((ticket) => ticket.sprint === sprint && ticket.state === state)
    .sort(byPlace);
}

/**
 * The board once ticket `number` moved to `to`: it takes its place in the column it goes to, the tickets after it
 * step down, and the column it left closes up; every column touched is numbered again from 0. Gives every ticket with
 * its new place (the others unchanged); a ticket not on the board leaves it as it is.
 */
export function moveTicket<Ticket extends PlacedTicket>(
  tickets: readonly Ticket[],
  number: number,
  to: Destination,
): Ticket[] {
  const moving = tickets.find((ticket) => ticket.number === number);
  if (!moving) return [...tickets];
  const sprint = to.sprint ?? moving.sprint;
  const state = to.state ?? moving.state;
  const others = tickets.filter((ticket) => ticket.number !== number);
  const target = columnOf(others, sprint, state);
  const at = Math.min(Math.max(0, Math.trunc(to.position ?? target.length)), target.length);
  const placed = new Map<number, { state: TicketState; sprint: number; position: number }>();
  [...target.slice(0, at), moving, ...target.slice(at)].forEach((ticket, position) => {
    placed.set(ticket.number, { state, sprint, position });
  });
  if (moving.sprint !== sprint || moving.state !== state) {
    columnOf(others, moving.sprint, moving.state).forEach((ticket, position) => {
      placed.set(ticket.number, { state: ticket.state, sprint: ticket.sprint, position });
    });
  }
  return tickets.map((ticket) => {
    const place = placed.get(ticket.number);
    return place ? { ...ticket, ...place } : ticket;
  });
}

/** The tickets whose column, sprint or place differ between two boards: what a move writes. */
export function changedPlaces<Ticket extends PlacedTicket>(
  before: readonly Ticket[],
  after: readonly Ticket[],
): Ticket[] {
  const was = new Map(before.map((ticket) => [ticket.number, ticket]));
  return after.filter((ticket) => {
    const old = was.get(ticket.number);
    return (
      !old ||
      old.state !== ticket.state ||
      old.sprint !== ticket.sprint ||
      old.position !== ticket.position
    );
  });
}

/** A state the board knows, else `to_do` (a row written by hand stays on the board). */
export const stateOf = (value: string): TicketState =>
  (TICKET_STATES as readonly string[]).includes(value) ? (value as TicketState) : "to_do";

/** The longest blocked reason (`Bloqué : attend la clé Stripe de test`). */
export const BLOCKED_REASON_MAX = 120;
