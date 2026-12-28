import type { ModuleHost } from "@koklo/shell";

/**
 * `review.overview` for /dev/shell (`?open=review`, KO-501): Koklo proposed 28 features and 8 were reviewed (board
 * FinRelecture), or with `&review=mid` all 28 are reviewed and Architecture is set aside (FinRelectureAccueilMilieu).
 * Only the Functional spec takes part in the review in sprint 5: the other deliverables have nothing to review.
 */
const DELIVERABLES = [
  "functional",
  "data",
  "architecture",
  "technical",
  "security",
  "design",
  "quality",
] as const;

export function demoReview(mid: boolean) {
  const functional = mid ? { toReview: 0, reviewed: 28 } : { toReview: 20, reviewed: 8 };
  const deliverables = DELIVERABLES.map((id) => ({
    id,
    takesPart: id === "functional",
    dismissed: mid && id === "architecture",
    ...(id === "functional" ? functional : { toReview: 0, reviewed: 0 }),
    total: id === "functional" ? 28 : 0,
    // The boards' morning: Koklo proposed at 9 o'clock.
    proposedAt: id === "functional" ? "2027-02-07T09:00:00Z" : null,
  }));
  return {
    version: { number: "0.1.0", state: "framing" },
    deliverables,
    toReview: functional.toReview,
  };
}

/** The host given, answering the Review's operation from the demo. */
export function withDemoReview(host: ModuleHost, mid: boolean): ModuleHost {
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) =>
      operation === "review.overview"
        ? Promise.resolve(demoReview(mid) as Output)
        : host.call<Output>(operation, input),
  };
}
