import { slugify } from "@koklo/domain";

const MAX_NAME_LENGTH = 100;
const SUFFIX = "-spec";
const NAME_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

export const REPO_NAME_RULE =
  "Nom de dépôt invalide : 1 à 100 caractères parmi lettres, chiffres, '.', '_' et '-' (ni '.', '..' ni suffixe '.git').";

/** Repository name refused before any network call: the caller translates it (`VALIDATION`, `invalid_name`). */
export class InvalidRepoNameError extends Error {
  constructor() {
    super(REPO_NAME_RULE);
    this.name = "InvalidRepoNameError";
  }
}

/** Slug of the project: used for the repository name and the manifest (`projet`). */
export const projectSlugOf = (projectName: string): string =>
  slugify(projectName, { maxLength: MAX_NAME_LENGTH - SUFFIX.length, fallback: "projet" });

/** A repository name GitHub accepts: pattern, neither `.` nor `..`, no `.git` suffix. */
export const isValidRepoName = (name: string): boolean =>
  NAME_PATTERN.test(name) && name !== "." && name !== ".." && !name.endsWith(".git");

/**
 * Name of the spec repository: the client's if it is valid, otherwise `InvalidRepoNameError` (before any
 * network); by default `<project slug>-spec`.
 */
export function specRepoName(projectName: string, requested: string | undefined): string {
  if (requested === undefined) return `${projectSlugOf(projectName)}${SUFFIX}`;
  if (!isValidRepoName(requested)) throw new InvalidRepoNameError();
  return requested;
}
