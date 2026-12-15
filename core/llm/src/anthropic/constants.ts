import { MAX_RESPONSE_BYTES } from "../common/constants.ts";
import { PROVIDER_BASE_URLS } from "../common/provider-urls.ts";

/** URL of the Anthropic API: a constant in the code, never configurable (no SSRF, TK-54 D2). */
export const ANTHROPIC_MESSAGES_URL = `${PROVIDER_BASE_URLS.anthropic}/messages`;
export const ANTHROPIC_API_VERSION = "2023-06-01";
/** Read cap of a response (bytes): beyond it, reading is interrupted. */
export const ANTHROPIC_MAX_RESPONSE_BYTES = MAX_RESPONSE_BYTES;
/** Default model of the four uses (decision A4). */
export const ANTHROPIC_DEFAULT_MODEL = "claude-sonnet-5-5";
