import type { CSSProperties } from "react";

// The screens' own layout, from board FinMaquettesADessiner's measures (a module ships no stylesheet).

/** A notice in the middle of the window: no list yet, nothing to draw, no access. */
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
export const TITLE: CSSProperties = { margin: 0, fontSize: 20, fontWeight: 600 };
export const LEAD: CSSProperties = { margin: 0, fontSize: 15, color: "var(--ko-muted)" };
export const MONO: CSSProperties = {
  fontFamily: "var(--ko-font-mono)",
  fontSize: 13,
  color: "var(--ko-muted)",
};

/** The canvas: the board's pale ground with a dot every 18 px. */
export const CANVAS_GROUND: CSSProperties = {
  backgroundColor: "light-dark(#f8f8fa, #141319)",
  backgroundImage:
    "radial-gradient(circle at center, var(--ko-border) 0, var(--ko-border) 1px, transparent 1.5px)",
  backgroundSize: "18px 18px",
};
