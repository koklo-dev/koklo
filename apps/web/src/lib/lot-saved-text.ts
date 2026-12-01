import { stackSavedText } from "./technical-labels.ts";

/** Ce qu'un lot enregistré dit de lui-même : « 4 choix enregistrés » (TK-115d), « 47 décisions acceptées » (TK-115h). */
export const lotSavedText = (count: number, lot?: "adr"): string => {
  if (lot !== "adr") return stackSavedText(count);
  const s = count > 1 ? "s" : "";
  return `${count} décision${s} acceptée${s}`;
};
