/** Reference of a GitHub PR read in `Ticket.pullRequest` (format: URL of the PR). */
export type ParsedPullRequestRef = {
  readonly owner: string;
  readonly name: string;
  readonly number: number;
};

const MAX_PULL_REQUEST_NUMBER = 2_147_483_647;
const PULL_REQUEST_URL =
  /^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})\/pull\/([1-9][0-9]{0,9})$/;

/**
 * Reads `https://github.com/<owner>/<repo>/pull/<n>`, nothing else: anchored parsing, without
 * normalization, which returns `undefined` (never an exception) for any other text, so that a
 * forged reference never names a repository other than the one it names.
 */
export function parsePullRequestRef(text: string): ParsedPullRequestRef | undefined {
  if (typeof text !== "string") return undefined;
  const match = PULL_REQUEST_URL.exec(text);
  if (!match) return undefined;
  const [, owner, name, digits] = match;
  const number = Number(digits);
  if (!owner || !name || name === "." || name === ".." || number > MAX_PULL_REQUEST_NUMBER) {
    return undefined;
  }
  return { owner, name, number };
}
