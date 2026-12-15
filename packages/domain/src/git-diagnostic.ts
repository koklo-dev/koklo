/**
 * Public OAuth error codes of GitHub (`error` field of the `/login/oauth/*` responses). An
 * allowlist: only these codes, which never contain a secret, may leave in a log.
 */
export const OAUTH_ERROR_CODES = [
  "access_denied",
  "application_suspended",
  "authorization_pending",
  "bad_refresh_token",
  "bad_verification_code",
  "device_flow_disabled",
  "expired_token",
  "incorrect_client_credentials",
  "incorrect_device_code",
  "invalid_client",
  "invalid_grant",
  "invalid_request",
  "invalid_scope",
  "redirect_uri_mismatch",
  "slow_down",
  "unauthorized_client",
  "unsupported_grant_type",
] as const;

export type OAuthErrorCode = (typeof OAUTH_ERROR_CODES)[number];

/** The code if it is exactly one of the known public codes, otherwise `undefined`. */
export function oauthErrorCodeOf(value: unknown): OAuthErrorCode | undefined {
  return OAUTH_ERROR_CODES.find((code) => code === value);
}

/**
 * Reason of a 403 refusal, closed enumeration computed by the adapter from GitHub's message.
 * Never the text itself: only one of these values may leave in a log.
 */
export const GIT_DENIALS = [
  "resource_not_accessible",
  "app_blocked",
  "access_policy",
  "saml_enforcement",
  "permission_missing",
  "other",
] as const;

export type GitDenial = (typeof GIT_DENIALS)[number];

/** The value if it is exactly one of the known reasons, otherwise `undefined`. */
export function gitDenialOf(value: unknown): GitDenial | undefined {
  return GIT_DENIALS.find((denial) => denial === value);
}

/** What can be said of a provider failure without leaking anything: status, public OAuth code, refusal reason. */
export type GitErrorDiagnostic = {
  readonly status?: number | undefined;
  readonly oauthError?: OAuthErrorCode | undefined;
  readonly denial?: GitDenial | undefined;
};

const HTTP_MIN = 100;
const HTTP_MAX = 599;

/** Valid HTTP status (integer 100-599) or `undefined`. */
export function httpStatusOf(value: unknown): number | undefined {
  return Number.isInteger(value) && (value as number) >= HTTP_MIN && (value as number) <= HTTP_MAX
    ? (value as number)
    : undefined;
}
