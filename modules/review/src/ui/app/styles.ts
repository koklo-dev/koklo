import type { CSSProperties } from "react";

// The screens' own layout, from the board's tokens (a module ships no stylesheet: its build is plain TypeScript).
export const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 21,
  minBlockSize: "100%",
  padding: "34px clamp(16px, 4cqi, 40px) 24px",
};
export const H1: CSSProperties = {
  margin: 0,
  fontSize: 28,
  fontWeight: 600,
  letterSpacing: "-0.02em",
  lineHeight: 1.2,
};
export const LEAD: CSSProperties = { margin: 0, fontSize: 15, color: "var(--ko-muted)" };
/** A title and the sentence under it, where the boards put them (FinRelecture). */
export const HEADING: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 5,
  paddingBlockStart: 3,
};
/** Three columns of cards at most, fewer as the window narrows (a card stays 300 px wide or more), one on a phone. */
export const GRID: CSSProperties = {
  display: "grid",
  gridTemplateColumns:
    "repeat(auto-fill, minmax(min(100%, max(300px, calc((100% - 32px) / 3))), 1fr))",
  gap: 16,
  margin: 0,
  padding: 0,
  // One pixel into the page's end padding, which nobody sees: the columns then start where the board's do, to the
  // fraction of a pixel, and their text is drawn as the board draws it (FinRelecture).
  marginInlineEnd: -1,
  listStyle: "none",
};
export const CARD: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  gap: 14,
  inlineSize: "100%",
  minBlockSize: 150,
  padding: "18px 20px",
  border: "1px solid var(--ko-border)",
  borderRadius: 20,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  textAlign: "start",
};
export const CARD_HEAD: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  inlineSize: "100%",
};
export const CARD_NAME: CSSProperties = { flex: 1, fontSize: 17, fontWeight: 600 };
export const CARD_LINES: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 2,
  lineHeight: 1.4,
};
export const ROUND_BUTTON: CSSProperties = {
  flex: "none",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  inlineSize: 40,
  blockSize: 40,
  border: "1px solid var(--ko-border)",
  borderRadius: 20,
  background: "transparent",
  color: "var(--ko-text)",
};
