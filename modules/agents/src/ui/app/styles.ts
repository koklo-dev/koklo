import type { CSSProperties } from "react";

// The screens' own layout, from the boards' tokens (a module ships no stylesheet: its build is plain TypeScript). The
// content runs to the window's edge (rule "full width").
export const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 16,
  minBlockSize: "100%",
  padding: "32px clamp(16px, 4cqi, 40px) 24px",
};
export const HEAD: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "flex-end",
  justifyContent: "space-between",
  gap: 16,
};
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
export const SMALL: CSSProperties = { margin: 0, fontSize: 14, color: "var(--ko-muted)" };
export const MUTED: CSSProperties = { color: "var(--ko-muted)" };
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
/** A bordered box: the status card, the rights' lists (boards FinAgentsFiche, FinAgentsPause). */
export const BOX: CSSProperties = {
  boxSizing: "border-box",
  border: "1px solid var(--ko-border)",
  borderRadius: 16,
};
/** The small heading above a box: `Ce qu’il peut faire`, `Dernières actions`. */
export const LABEL: CSSProperties = {
  margin: 0,
  fontSize: 13,
  fontWeight: 600,
  color: "var(--ko-muted)",
};
/** The dot before what an agent does now: green at work, grey paused or idle. */
export const dot = (on: boolean): CSSProperties => ({
  display: "inline-block",
  flex: "none",
  inlineSize: 7,
  blockSize: 7,
  borderRadius: "50%",
  background: on ? "var(--ko-green)" : "var(--ko-border-strong)",
});
/** `Débrancher…`: a red word, no frame (boards FinAgentsFiche). */
export const DANGER_LINK: CSSProperties = {
  padding: "8px 6px",
  border: 0,
  background: "none",
  color: "var(--ko-danger-text)",
  font: "inherit",
  fontSize: 14,
  fontWeight: 600,
  cursor: "pointer",
};
/** A word that opens something, without a button's frame (`Tout voir`). */
export const PLAIN_LINK: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 2,
  padding: 0,
  border: 0,
  background: "none",
  color: "var(--ko-muted)",
  font: "inherit",
  fontSize: 14,
};
