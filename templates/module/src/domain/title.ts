/**
 * The module's business rules: pure functions, no database, network or clock, so they are tested on their own and
 * shared by every operation. Replace this example with the module's own rules.
 */

/** The longest title the module accepts, in characters. */
export const TITLE_MAX_LENGTH = 120;

export type TitleIssue = "empty" | "tooLong";

/** A title as people meant it: no space at either end, and one space between words. */
export function cleanTitle(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** What is wrong with a cleaned title, if anything. */
export function titleIssue(title: string): TitleIssue | undefined {
  if (title.length === 0) return "empty";
  if ([...title].length > TITLE_MAX_LENGTH) return "tooLong";
  return undefined;
}
