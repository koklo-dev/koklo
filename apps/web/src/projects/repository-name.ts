/** The longest name a repository takes, leaving room for a number when the name is already used. */
const MAX_LENGTH = 95;

/**
 * The repository a project's name makes, as the form shows it before the project exists: the same rule as the API's
 * (accents removed, letters and digits joined by dashes). The API numbers it when the name is already taken, which only
 * it knows.
 */
export function repositoryNameOf(projectName: string): string {
  const slug = projectName
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .slice(0, MAX_LENGTH)
    .replaceAll(/-+$/g, "");
  return slug.length >= 2 ? slug : "projet";
}

/** The branch a repository Koklo creates follows: the same as the API's and the worker's. */
export const NEW_REPOSITORY_BRANCH = "main";
