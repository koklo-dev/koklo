import type { CSSProperties } from "react";

/**
 * The edge of a colour swatch: faint in the light theme, lighter in the dark one so that a dark colour (Encre, #1D1B1F)
 * still shows its shape on the dark window (KO-711).
 */
export const SWATCH_EDGE = (light = "var(--ko-border)") =>
  `inset 0 0 0 1px light-dark(${light}, rgba(255, 255, 255, 0.2))`;

// The screens' own layout, from the board's tokens (a module ships no stylesheet: its build is plain TypeScript).
export const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 20,
  minBlockSize: "100%",
  padding: "32px clamp(16px, 4cqi, 40px) 24px",
};
export const HEADING: CSSProperties = { display: "flex", flexDirection: "column", gap: 2 };
export const H1: CSSProperties = {
  margin: 0,
  fontSize: 28,
  fontWeight: 600,
  letterSpacing: "-0.02em",
};
export const LEAD: CSSProperties = {
  margin: 0,
  fontSize: 15,
  color: "var(--ko-muted)",
};
export const H2: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600 };
/** Three cards side by side (FinDesign), one under the other as the window narrows. */
export const CARDS: CSSProperties = {
  display: "grid",
  gridTemplateColumns:
    "repeat(auto-fill, minmax(min(100%, max(260px, calc((100% - 32px) / 3))), 1fr))",
  gap: 16,
  margin: 0,
  padding: 0,
  listStyle: "none",
};
export const CARD: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 12,
  inlineSize: "100%",
  blockSize: "100%",
  padding: "18px 20px",
  border: "1px solid var(--ko-border)",
  borderRadius: 20,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  fontFamily: "inherit",
  lineHeight: "normal",
  textAlign: "start",
  cursor: "pointer",
};
export const CARD_HEAD: CSSProperties = {
  display: "flex",
  alignItems: "center",
  inlineSize: "100%",
};
export const CARD_NAME: CSSProperties = { flex: 1, fontSize: 17, fontWeight: 600 };
export const CARD_LINE: CSSProperties = { fontSize: 14, color: "var(--ko-muted)" };
export const SWATCHES: CSSProperties = { display: "flex", gap: 6, inlineSize: "100%" };
export const SWATCH: CSSProperties = {
  flex: 1,
  blockSize: 28,
  borderRadius: 8,
  boxShadow: SWATCH_EDGE("rgba(0,0,0,.06)"),
};
export const BIG: CSSProperties = { fontSize: 28, fontWeight: 600, letterSpacing: "-0.02em" };
export const TRACK: CSSProperties = {
  display: "block",
  inlineSize: "100%",
  blockSize: 6,
  borderRadius: 3,
  background: "var(--ko-chip)",
  overflow: "hidden",
};
export const FILL: CSSProperties = {
  display: "block",
  blockSize: "100%",
  borderRadius: 3,
  background: "var(--ko-green)",
};
export const SECTION: CSSProperties = { display: "flex", flexDirection: "column", gap: 10 };
/** The four steps, side by side in one frame. */
export const STEPS: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  margin: 0,
  padding: "16px 18px",
  listStyle: "none",
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
  gap: 16,
};
export const STEP: CSSProperties = {
  flex: "1 1 180px",
  display: "flex",
  alignItems: "flex-start",
  gap: 10,
  minInlineSize: 0,
};
export const DOT: CSSProperties = {
  flex: "0 0 auto",
  inlineSize: 26,
  blockSize: 26,
  borderRadius: 13,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 13,
  fontWeight: 600,
};
export const DOT_DONE: CSSProperties = {
  ...DOT,
  background: "var(--ko-green-bg)",
  color: "var(--ko-green-text)",
};
export const DOT_NOW: CSSProperties = {
  ...DOT,
  background: "var(--ko-ink)",
  color: "var(--ko-on-ink)",
};
export const DOT_TODO: CSSProperties = {
  ...DOT,
  background: "var(--ko-chip)",
  color: "var(--ko-muted)",
};
export const STEP_TEXT: CSSProperties = {
  flex: 1,
  display: "flex",
  flexDirection: "column",
  gap: 2,
  minInlineSize: 0,
};
export const STEP_NAME: CSSProperties = { fontSize: 15, fontWeight: 600 };
export const STEP_DETAIL: CSSProperties = {
  fontSize: 13,
  lineHeight: 1.35,
  color: "var(--ko-muted)",
};
/** `Ce que l’agent de code reçoit pour chaque écran`: a sunken box. */
export const SUNKEN: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 10,
  padding: "18px 20px",
  borderRadius: 20,
  background: "var(--ko-sunken)",
};
export const SUNKEN_TEXT: CSSProperties = { ...LEAD, lineHeight: 1.5 };
/** The empty state's logo: a framed square, then its words and buttons. */
export const LOGO_BOX: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 16,
  padding: "16px 18px",
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
};
export const LOGO_PICTURE: CSSProperties = {
  inlineSize: 56,
  blockSize: 56,
  borderRadius: 14,
  objectFit: "contain",
  background: "var(--ko-sunken)",
};
export const ROW: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 8,
};
/** `Figé pour v0.1.0.` (FinDesignFige, KO-711): a green band with the lock, across the page. */
export const FROZEN: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 16,
  margin: 0,
  padding: "14px 18px",
  borderRadius: 16,
  background: "var(--ko-green-bg)",
  color: "var(--ko-text)",
  fontSize: 15,
  lineHeight: 1.45,
};
export const FROZEN_ICON: CSSProperties = { flex: "0 0 auto", color: "var(--ko-green-text)" };
