import type { CSSProperties } from "react";

/** The notes' card (board FinRecetteNotes): a group's title on the left, its sentence on the right, one row each. */
export const NOTES_CARD: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "254px minmax(0, 1fr)",
  border: "1px solid var(--ko-border)",
  borderRadius: 16,
  overflow: "hidden",
  margin: 0,
};
export const ROW_TITLE: CSSProperties = {
  margin: 0,
  padding: "12px 18px",
  fontSize: 15,
  fontWeight: 600,
  lineHeight: "22px",
};
export const ROW_TEXT: CSSProperties = {
  margin: 0,
  padding: "12px 32px 12px 0",
  fontSize: 15,
  lineHeight: "22px",
};
/** Every row but the first is drawn under a line, which its text does not move (the board's rows are 47 px). */
export const ruled = (style: CSSProperties, index: number): CSSProperties =>
  index === 0
    ? style
    : {
        ...style,
        borderBlockStart: "1px solid var(--ko-border)",
        paddingBlockStart: 11,
        paddingBlockEnd: 13,
      };
