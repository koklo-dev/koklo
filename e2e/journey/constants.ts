import { fileURLToPath } from "node:url";

export const WEB_PORT = 4175;
export const API_PORT = 4001;
/** The worker's terminal output: where the stub mailbox reads the emails Koklo sends. */
export const MAIL_LOG = fileURLToPath(new URL("./mail.log", import.meta.url));
