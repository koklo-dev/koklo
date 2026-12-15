/** Owner of a repository: `kind` is read from the provider, never inferred (ADR 0009). */
export type GitOwner = {
  readonly kind: "organization" | "user";
  readonly login: string;
};

/** Installation of the Git application for an owner. */
export type GitInstallation = {
  readonly id: string;
  readonly owner: GitOwner;
};
