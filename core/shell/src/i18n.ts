import { type BoundMessages, bindMessages } from "@koklo/kit";
import * as messages from "./generated/paraglide/messages/_index.js";

/** The shell's own catalog (`src/messages/{fr,en}.json`); modules bring theirs through the `translate` prop. */
export const shellMessages = messages;
export type ShellMessages = BoundMessages<typeof messages>;

export function shellMessagesFor(locale: string): ShellMessages {
  return bindMessages(messages, locale);
}
