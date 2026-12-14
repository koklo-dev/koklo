import { kitMessages, messagesOf } from "@koklo/kit";

/**
 * A stored message of the platform (log entry, notification, email): a key of the Kit's catalog and its parameters,
 * both checked against the compiled catalog at build time (KO-024).
 */
export const kitMessage = messagesOf(kitMessages);
