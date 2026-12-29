import type { CSSProperties } from "react";

// The screens' own layout, from the boards' tokens (a module ships no stylesheet: its build is plain TypeScript).
export const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 24,
  minBlockSize: "100%",
  maxInlineSize: 960,
  padding: "32px clamp(16px, 4cqi, 40px) 24px",
};
export const TITLE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 12,
};
export const H1: CSSProperties = {
  margin: 0,
  fontSize: 32,
  fontWeight: 600,
  letterSpacing: "-0.02em",
};
export const H2: CSSProperties = { margin: 0, fontSize: 20, fontWeight: 600 };
export const H3: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600 };
export const LEAD: CSSProperties = {
  margin: 0,
  fontSize: 15,
  lineHeight: 1.5,
  color: "var(--ko-muted)",
};
export const GOAL: CSSProperties = { ...LEAD, marginBlockStart: 6 };
export const MUTED: CSSProperties = { color: "var(--ko-muted)" };
export const STRONG: CSSProperties = { fontWeight: 600 };
/** The state after the version's number: neutral while framing, amber while it waits for the client. */
export const PILL: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  blockSize: 26,
  boxSizing: "border-box",
  padding: "0 10px",
  borderRadius: 13,
  whiteSpace: "nowrap",
  fontSize: 13,
  fontWeight: 600,
  background: "var(--ko-chip)",
  color: "var(--ko-text)",
};
export const PILL_WAITING: CSSProperties = {
  ...PILL,
  background: "var(--ko-amber-bg)",
  color: "var(--ko-amber-text)",
};
/** The steps' frame: a plain border, no fill. */
export const STEPS_BOX: CSSProperties = {
  boxSizing: "border-box",
  padding: 20,
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
};
/** A framed block of the page: the card of what comes next. */
export const BOX: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 14,
  padding: "20px 22px",
  border: "1px solid var(--ko-border)",
  borderRadius: 20,
  background: "var(--ko-raised)",
};
export const STEPS: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
  gap: 12,
  margin: 0,
  padding: 0,
  listStyle: "none",
};
export const STEP: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 8,
  minInlineSize: 0,
};
export const STEP_BAR: CSSProperties = { display: "block", blockSize: 6, borderRadius: 3 };
export const STEP_NAME: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 4,
  fontSize: 15,
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};
export const STEP_DETAIL: CSSProperties = {
  fontSize: 13,
  color: "var(--ko-muted)",
  minBlockSize: "1.5em",
};
export const CARD_HEAD: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  flexWrap: "wrap",
  gap: 16,
};
export const CARD_TITLES: CSSProperties = {
  flex: 1,
  display: "flex",
  flexDirection: "column",
  gap: 4,
  minInlineSize: 240,
};
/** "Ce que fera votre site · 6 groupes…": a name, then its line, as the board lays them out. */
export const PARTS: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 240px) minmax(0, 1fr)",
  gap: "8px 16px",
  margin: 0,
  fontSize: 15,
};
export const PROGRESS: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 200px) minmax(0, 1fr) minmax(0, 170px)",
  alignItems: "center",
  gap: "12px 16px",
  margin: 0,
  padding: 0,
  listStyle: "none",
  fontSize: 15,
};
export const TRACK: CSSProperties = {
  blockSize: 6,
  borderRadius: 3,
  background: "var(--ko-chip)",
  overflow: "hidden",
};
export const FILL: CSSProperties = {
  display: "block",
  blockSize: "100%",
  background: "var(--ko-green)",
};
/** The table's state column: green once frozen. */
export const FROZEN: CSSProperties = { color: "var(--ko-green-text)" };
/** A deliverable's state in the table: 14 px, semibold. */
export const STATE_CELL: CSSProperties = { fontSize: 14, fontWeight: 600 };
export const DIALOG_BODY: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 16,
  marginBlockStart: 16,
};
export const CHECK_LINE: CSSProperties = { display: "flex", alignItems: "center", gap: 10 };
export const TEXTAREA: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  padding: "12px 14px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 14,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 15,
  lineHeight: 1.5,
  resize: "none",
};
export const ACTIONS: CSSProperties = {
  display: "flex",
  justifyContent: "flex-end",
  alignItems: "center",
  gap: 8,
};
/** A table cell's content: the boards' rows are 45 px apart, roomier than a list of items. */
export const CELL: CSSProperties = { display: "block", lineHeight: "26px", paddingBlockStart: 2 };
export const CELL_STRONG: CSSProperties = { ...CELL, ...STRONG };
export const CELL_MUTED: CSSProperties = {
  ...CELL,
  ...MUTED,
  fontSize: 14,
  lineHeight: "27px",
  paddingBlockStart: 1,
};
/** A cell that keeps to one line, cut with an ellipsis. */
export const ELLIPSIS: CSSProperties = {
  minInlineSize: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};
/** An element's number, `F-031`. */
export const NUMBER: CSSProperties = {
  ...CELL,
  fontFamily: "var(--ko-font-mono)",
  fontSize: 13,
  color: "var(--ko-muted)",
};
/** An element's state while it waits: "À cadrer", "Sans version". */
export const WAITING: CSSProperties = { color: "var(--ko-amber-text)" };
