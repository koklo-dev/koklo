/**
 * The tests a CI reports (sprint 9's `tickets.reportTests`, sprint 10's `acceptance.reportRun`): one shape, one way to
 * read their scenario tags, so a ticket's pull request and the acceptance campaign count a test the same. A scenario's
 * tag is its criterion's (`@TS-016-1`); a test carrying only its feature's (`@TS-016`) proves every criterion of it.
 */
import { z } from "zod";

/** How many tests a report may hold, and how many tags one test may carry. */
export const REPORT_TESTS_MAX = 20_000;
export const TEST_TAGS_MAX = 20;

/** A test as the CI reports it: its name, its outcome, and its scenario tags besides those its name holds. */
export const reportedTest = z.object({
  name: z.string().trim().min(1).max(500),
  outcome: z.enum(["passed", "failed", "skipped"]),
  /** Its scenario tags (`@TS-016-1`, `@TS-016`), besides those its name holds. */
  tags: z.array(z.string().trim().max(40)).max(TEST_TAGS_MAX).optional(),
});
export type ReportedTest = z.infer<typeof reportedTest>;

/** `@TS-016-1` and `@ts-016` alike, inside a test's name or its tags. */
const SCENARIO_TAG = /@TS-\d{1,6}(?:-\d{1,3})?(?!\d)/gi;

/**
 * The scenario tags a test carries, as written (a criterion's `@TS-016-1` or a feature's `@TS-016`): those of its name
 * and its own tags, upper case, once each.
 */
export function scenarioTagsOf(test: {
  readonly name: string;
  readonly tags?: readonly string[];
}): string[] {
  const found = [test.name, ...(test.tags ?? [])].flatMap((text) => text.match(SCENARIO_TAG) ?? []);
  return [...new Set(found.map((tag) => tag.toUpperCase()))];
}

/** `@TS-016-1` → `@TS-016`: the feature a scenario tag belongs to (a feature's tag is its own). */
export function featureTagOf(tag: string): string {
  return tag.replace(/^(@TS-\d+)-\d+$/i, "$1").toUpperCase();
}
