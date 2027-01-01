import type { bindMessages } from "@koklo/kit";
import type { MockupScreenState, SupportId } from "../../domain/screens.ts";
import type { mockupsMessages } from "../../messages.ts";

export type Messages = ReturnType<typeof bindMessages<typeof mockupsMessages>>;

/** Where a screen stands, as the sidebar says it at the end of its line: "à dessiner", "chez Marie". */
export function stateWord(m: Messages, state: MockupScreenState, client: string): string {
  switch (state) {
    case "to_draw":
      return m["mockups.state.toDraw"]();
    case "drawing":
      return m["mockups.state.drawing"]();
    case "to_review":
      return m["mockups.state.toReview"]();
    case "with_client":
      return m["mockups.state.withClient"]({ client });
    case "validated":
      return m["mockups.state.validated"]();
  }
}

/** Where a screen stands, as its bar's chip says it: "À dessiner", "L'agent dessine", "Chez Marie". */
export function stateChip(m: Messages, state: MockupScreenState, client: string): string {
  switch (state) {
    case "to_draw":
      return m["mockups.chip.toDraw"]();
    case "drawing":
      return m["mockups.chip.drawing"]();
    case "to_review":
      return m["mockups.chip.toReview"]();
    case "with_client":
      return m["mockups.chip.withClient"]({ client });
    case "validated":
      return m["mockups.chip.validated"]();
  }
}

export function supportName(m: Messages, id: SupportId): string {
  switch (id) {
    case "phone":
      return m["mockups.support.phone"]();
    case "desktop":
      return m["mockups.support.desktop"]();
    case "tablet":
      return m["mockups.support.tablet"]();
  }
}

/** The client's first name with a capital ("Marie"), else the catalog's word for her (the French "the client"). */
export const clientWord = (m: Messages, client: string | null): string =>
  client ?? m["mockups.client.fallback"]();

/** The same word at the start of a sentence("The client leaves a note…"). */
export const capitalized = (text: string): string =>
  text.charAt(0).toLocaleUpperCase() + text.slice(1);
