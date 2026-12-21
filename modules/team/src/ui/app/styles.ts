import type { CSSProperties } from "react";

// The window's own layout, from the boards' tokens (a module ships no stylesheet: its build is plain TypeScript).
export const PAGE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 20,
  padding: "24px 40px",
  maxInlineSize: 960,
};
export const HEAD: CSSProperties = { display: "flex", alignItems: "flex-end", gap: 16 };
export const TITLE: CSSProperties = {
  margin: 0,
  fontSize: 28,
  fontWeight: 600,
  letterSpacing: "-0.02em",
  lineHeight: 1.2,
};
export const LEAD: CSSProperties = { margin: "4px 0 0", fontSize: 15, color: "var(--ko-muted)" };
export const NOTE: CSSProperties = { margin: 0, fontSize: 13, color: "var(--ko-muted)" };
export const FRAME: CSSProperties = {
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
  overflow: "hidden",
};
export const TABLE: CSSProperties = {
  inlineSize: "100%",
  borderCollapse: "collapse",
  tableLayout: "fixed",
  fontSize: 15,
};
export const TH: CSSProperties = {
  textAlign: "start",
  padding: "10px 16px",
  fontSize: 13,
  fontWeight: 600,
  color: "var(--ko-muted)",
};
export const TD: CSSProperties = { padding: "10px 16px", verticalAlign: "middle" };
export const ROW: CSSProperties = { borderBlockStart: "1px solid var(--ko-border)" };
export const HEAD_ROW: CSSProperties = { background: "var(--ko-chip)" };
export const STACK: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  lineHeight: 1.3,
  minInlineSize: 0,
};
export const SUB: CSSProperties = { fontSize: 13, color: "var(--ko-muted)" };
export const VISUALLY_HIDDEN: CSSProperties = {
  position: "absolute",
  inlineSize: 1,
  blockSize: 1,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
};

/** The avatar's colours, by tone (the shell's `avatarToneOf`): a white letter on a tone dark enough for WCAG AA, dark on amber. */
export const AVATAR: Record<string, CSSProperties> = {
  amber: { background: "#f59e0b", color: "#16141f" },
  teal: { background: "#0f766e", color: "#fff" },
  pink: { background: "#be185d", color: "#fff" },
  blue: { background: "#1d4ed8", color: "#fff" },
  green: { background: "#15803d", color: "#fff" },
  orange: { background: "#c2410c", color: "#fff" },
};
