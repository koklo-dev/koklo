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
export const SECTION_TITLE: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600 };
/** Koklo's proposal (as the Tickets' breakdown): the violet card, its sparkle, its two lines and its one action. */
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
export const CARD_TITLE: CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600 };
export const CARD_LEAD: CSSProperties = { margin: 0, fontSize: 14, color: "var(--ko-muted)" };
export const CELL: CSSProperties = { fontSize: 14 };
export const CELL_STRONG: CSSProperties = { fontSize: 15, fontWeight: 600 };
export const CELL_MUTED: CSSProperties = { color: "var(--ko-muted)" };
/** A form's field: its label above its box. */
export const FIELD: CSSProperties = { display: "flex", flexDirection: "column", gap: 6 };
export const LABEL: CSSProperties = { fontWeight: 600, fontSize: 14 };
export const INPUT: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  padding: "9px 12px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 15,
};
export const ERROR: CSSProperties = { margin: 0, fontSize: 14, color: "var(--ko-danger-text)" };
export const ROW_ACTIONS: CSSProperties = { display: "flex", gap: 4, justifyContent: "flex-end" };
