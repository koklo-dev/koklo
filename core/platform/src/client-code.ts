/**
 * The rules of the 6-digit code a client types to sign in (KO-305), shared by the API that enforces them and the screen
 * that tells her about them.
 */
export const CLIENT_CODE_EXPIRES_IN = 600;
export const CLIENT_CODE_EXPIRES_IN_MINUTES = CLIENT_CODE_EXPIRES_IN / 60;
export const CLIENT_CODE_ATTEMPTS = 5;
/** She waits this long between two codes (the page counts it down too). */
export const CLIENT_CODE_COOLDOWN_SECONDS = 60;
