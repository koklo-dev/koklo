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
/** The banner of the overview: where the version followed stands, and the one action that goes with it. */
export const BANNER: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 16,
  boxSizing: "border-box",
  minBlockSize: 76,
  padding: "14px 16px 14px 20px",
  borderRadius: 16,
  background: "var(--ko-chip)",
};
export const BANNER_LIVE: CSSProperties = { ...BANNER, background: "var(--ko-green-bg)" };
export const BANNER_FAILED: CSSProperties = { ...BANNER, background: "var(--ko-red-bg)" };
export const BANNER_TEXT: CSSProperties = {
  flex: 1,
  minInlineSize: 0,
  display: "flex",
  flexDirection: "column",
  gap: 3,
};
export const BANNER_TITLE: CSSProperties = { margin: 0, fontSize: 16, fontWeight: 600 };
export const BANNER_LEAD: CSSProperties = { margin: 0, fontSize: 14, color: "var(--ko-muted)" };
export const CELL: CSSProperties = { fontSize: 14 };
export const CELL_STRONG: CSSProperties = { fontSize: 15, fontWeight: 600 };
export const CELL_MUTED: CSSProperties = { fontSize: 14, color: "var(--ko-muted)" };
export const MONO: CSSProperties = { fontFamily: "var(--ko-font-mono)", fontSize: 13 };
export const FOOT: CSSProperties = { margin: 0, fontSize: 13, color: "var(--ko-muted)" };
/** A card of facts: label on the left, value on the right (Raccordement, Détails sur GitHub). */
export const FACTS: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(140px, 220px) minmax(0, 1fr)",
  columnGap: 24,
  margin: 0,
  padding: "4px 20px",
  borderRadius: 16,
  background: "var(--ko-raised)",
  boxShadow: "0 1px 2px rgb(0 0 0 / 0.04)",
};
export const FACT_LABEL: CSSProperties = {
  margin: 0,
  padding: "13px 0",
  fontSize: 14,
  color: "var(--ko-muted)",
  borderBlockEnd: "1px solid var(--ko-border)",
};
export const FACT_VALUE: CSSProperties = {
  margin: 0,
  padding: "13px 0",
  fontSize: 15,
  borderBlockEnd: "1px solid var(--ko-border)",
  overflowWrap: "anywhere",
};
export const LINK: CSSProperties = { color: "var(--ko-text)", fontWeight: 500 };
export const ACTIONS: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: 10,
  alignItems: "center",
};
