import type { CSSProperties } from "react";

// The screens' own layout, from the boards' tokens (a module ships no stylesheet: its build is plain TypeScript). The
// content runs to the window's edge (rule "full width").
export const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 24,
  minBlockSize: "100%",
  padding: "32px clamp(16px, 4cqi, 40px) 24px",
};
export const HEAD: CSSProperties = { display: "flex", flexDirection: "column", gap: 6 };
export const H1: CSSProperties = {
  margin: 0,
  fontSize: 28,
  fontWeight: 600,
  letterSpacing: "-0.02em",
};
export const LEAD: CSSProperties = {
  margin: 0,
  fontSize: 15,
  lineHeight: 1.5,
  color: "var(--ko-muted)",
};
/** A page with nothing to show yet: what it waits for, centred, and the one action that moves it on. */
export const CENTER: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: 12,
  minBlockSize: "100%",
  padding: 32,
  textAlign: "center",
};
export const NOTICE_TITLE: CSSProperties = { margin: 0, fontSize: 20, fontWeight: 600 };
export const ALERT: CSSProperties = { display: "flex", alignItems: "center", gap: 12 };
/** A table's cell text (board FinTicketsDecoupage): 14 px, the ticket's name stronger, its count muted. */
export const CELL: CSSProperties = { fontSize: 14 };
export const CELL_STRONG: CSSProperties = { fontSize: 15, fontWeight: 600 };
export const CELL_MUTED: CSSProperties = { color: "var(--ko-muted)" };
export const ELLIPSIS: CSSProperties = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};
/** Koklo's proposal (board FinTicketsDecoupage): the violet card, its sparkle, its two lines and its one action. */
export const CARD: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  minBlockSize: 68,
  boxSizing: "border-box",
  padding: "10px 14px 10px 18px",
  borderRadius: 16,
  background: "var(--ko-koklo-bg)",
};
export const CARD_TEXT: CSSProperties = { flex: 1, minInlineSize: 0 };
// Two pixels lower than its line puts it, where the board draws it.
export const CARD_TITLE: CSSProperties = {
  margin: 0,
  fontSize: 15,
  fontWeight: 600,
  position: "relative",
  insetBlockStart: 2,
};
export const CARD_LEAD: CSSProperties = { margin: 0, fontSize: 14, color: "var(--ko-muted)" };
/** A proposed ticket's row is 35.5 px high on the board: each cell one block line. */
export const ROW: CSSProperties = { display: "block", lineHeight: "18.5px" };
/** The 14 px cells and the headers sit half a pixel to a pixel higher than their line puts them on the board. */
export const RAISED: CSSProperties = { position: "relative", insetBlockStart: -0.5 };
export const HEADER: CSSProperties = { position: "relative", insetBlockStart: -1 };
/** A section's heading on the Sprints page (board FinTickets): `À regarder maintenant`, `Sprints`. */
export const SECTION_TITLE: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600 };
/** A ticket's title that opens its page (KO-905): a button that keeps the text's look where it stands. */
export const PLAIN_BUTTON: CSSProperties = {
  padding: 0,
  border: 0,
  background: "none",
  color: "inherit",
  font: "inherit",
  textAlign: "start",
  cursor: "pointer",
};

/**
 * A click anywhere on a ticket's row or card opens it, except on what holds its own action (its title's button, its
 * menu and the menu's lines, which React bubbles up from their layer).
 */
export const opensOn =
  (open: () => void) =>
  (event: { target: EventTarget | null }): void => {
    const target = event.target as Element | null;
    if (target?.closest?.("button, a, [role='menuitem'], [role='menu']")) return;
    open();
  };
