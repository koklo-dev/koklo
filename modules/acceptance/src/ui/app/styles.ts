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
