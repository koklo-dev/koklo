import { fileURLToPath } from "node:url";

export const WEB_PORT = 4175;
export const API_PORT = 4001;
/** The worker's terminal output: where the stub mailbox reads the emails Koklo sends. */
export const MAIL_LOG = fileURLToPath(new URL("./mail.log", import.meta.url));

/**
 * One screenshot per step of the journey, in a folder per project (`english-toronto`, `french`). They are not compared
 * pixel by pixel with the boards (see README.md); CI keeps them as an artifact.
 */
export const SHOTS_DIR = fileURLToPath(new URL("../journey-screenshots/", import.meta.url));

/** The secret GitHub signs its webhooks with in the tickets journey (`playwright.tickets.config.ts`, KO-913). */
export const WEBHOOK_SECRET = "journey-webhook-secret";
