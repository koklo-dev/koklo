import { messagesOf } from "@koklo/kit";
import * as moduleTemplateMessages from "./generated/paraglide/messages/_index.js";

/** The module's messages, compiled by Paraglide JS from `src/messages/{fr,en}.json` (`pnpm messages`). */
export { moduleTemplateMessages };

/** A stored message of the module (log entry, notification): key and parameters checked against the catalog. */
export const message = messagesOf(moduleTemplateMessages);
