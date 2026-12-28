import type { CSSProperties } from "react";

// The screens' own layout, from the board's tokens (a module ships no stylesheet: its build is plain TypeScript).
export const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 16,
  minBlockSize: "100%",
  padding: "34px clamp(16px, 4cqi, 40px) 24px",
};
export const MUTED: CSSProperties = { margin: 0, color: "var(--ko-muted)" };
export const ROW: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  flexWrap: "wrap",
};
export const H1: CSSProperties = {
  margin: 0,
  fontSize: 28,
  fontWeight: 600,
  letterSpacing: "-0.02em",
  lineHeight: 1.2,
};
export const H2: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600 };
export const BOX: CSSProperties = {
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
  overflow: "hidden",
};
export const NUMBER: CSSProperties = {
  fontFamily: "var(--ko-font-mono)",
  fontSize: 13,
  color: "var(--ko-muted)",
};
export const ELLIPSIS: CSSProperties = {
  minInlineSize: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};
/** A field that reads as the text it edits, its border showing on focus. */
export const FIELD: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  margin: 0,
  padding: "2px 8px",
  marginInline: -9,
  border: "1px solid transparent",
  borderRadius: 10,
  background: "transparent",
  color: "inherit",
  font: "inherit",
  resize: "none",
};
export const INPUT: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  minBlockSize: 40,
  padding: "8px 12px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
};
export const SELECT: CSSProperties = {
  ...INPUT,
  inlineSize: "auto",
  minBlockSize: 34,
  padding: "4px 10px",
  borderRadius: 10,
  fontWeight: 600,
};
/** The row under a title: "Planned for" on the left, what the person can do on the right. */
export const BAR: CSSProperties = { ...ROW, justifyContent: "space-between" };
/** The buttons at the end of that row: 2 px taller than "Planned for", which must not move the table under it. */
export const ACTIONS: CSSProperties = { ...ROW, marginBlock: -1 };
/** The boards' bold in a list or a banner is semibold, where the browser's `strong` is heavier. */
export const STRONG: CSSProperties = { fontWeight: 600 };
/** A title and the line under it, where the boards put them (FinCadrageGroupe, FinCadrageRecherche). */
export const HEADING: CSSProperties = {
  display: "grid",
  gap: 6,
  paddingBlockStart: 2,
};
/** A title row holds the height of the search field, with or without it. */
export const TITLE_ROW: CSSProperties = { minBlockSize: 40, marginBlock: "-1px 2px" };
/** A table that becomes one column when the window is narrow (`ko-table--stack`). */
export const FIT: CSSProperties = { containerType: "inline-size" };
