/**
 * User token given by the caller; the instants are ISO-8601 UTC.
 * WARNING: carries secrets (`token`, `refreshToken`). Never log it,
 * serialize it or include it in an error.
 */
export type GitUserCredentials = {
  readonly token: string;
  readonly expiresAt: string;
  readonly refreshToken?: string;
  readonly refreshExpiresAt?: string;
};

/**
 * Authentication context passed explicitly to each port operation.
 * WARNING: carries secrets (`token`). Never log it, serialize it
 * or include it in an error.
 */
export type GitAuth =
  | { readonly kind: "installation"; readonly token: string; readonly expiresAt: string }
  | ({ readonly kind: "user" } & GitUserCredentials);

export type GitAuthKind = GitAuth["kind"];
