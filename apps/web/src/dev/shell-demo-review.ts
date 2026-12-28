import { calendarDateIn, zonedInstant } from "@koklo/kit/time";
import type { ModuleHost } from "@koklo/shell";
import { GROUPS } from "./shell-demo-functional.ts";

/**
 * The Review for /dev/shell (`?open=review`, KO-501, KO-502): Koklo proposed the demo's 28 features this morning and 8
 * were reviewed, Prestations and five of Réservation d’un créneau (boards FinRelecture, FinRelectureFonctionnel,
 * FinRelectureGroupe), or with `&review=mid` all 28 are reviewed, one of them modified, and Architecture is set aside
 * (FinRelectureAccueilMilieu, FinRelectureFin). Only the Functional spec takes part in the review in sprint 5: the other
 * deliverables have nothing to review. "Accepter les N" accepts in the demo, until the page is reloaded.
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

type State = "to_review" | "accepted" | "modified";

/** The demo's proposals, numbered as the Functional demo numbers its features. */
function proposals(mid: boolean) {
  let number = 0;
  return GROUPS.flatMap(([group, , , lines]) =>
    lines.map(([title, summary]) => {
      number += 1;
      const reviewed = mid || group === "prestations" || (group === "reservation" && number <= 8);
      const state: State = !reviewed ? "to_review" : mid && number === 6 ? "modified" : "accepted";
      return { id: `F-${String(number).padStart(3, "0")}`, group, title, summary, state };
    }),
  );
}

/** Koklo proposed at 9 o'clock today, in the reader's zone: "ce matin". */
function thisMorning() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zonedInstant(calendarDateIn(Date.now(), zone), { hour: 9 }, zone).toISOString();
}

const countsOf = (list: readonly { state: State }[]) => {
  const toReview = list.filter((item) => item.state === "to_review").length;
  return { toReview, reviewed: list.length - toReview, total: list.length };
};

function overview(mid: boolean, items: ReturnType<typeof proposals>) {
  const functional = countsOf(items);
  const deliverables = DELIVERABLES.map((id) => ({
    id,
    takesPart: id === "functional",
    dismissed: mid && id === "architecture",
    ...(id === "functional" ? functional : { toReview: 0, reviewed: 0, total: 0 }),
    proposedAt: id === "functional" ? thisMorning() : null,
    groups: id === "functional" ? "functional.reviewGroups" : null,
    acceptGroup: id === "functional" ? "functional.acceptGroup" : null,
  }));
  return {
    version: { number: "0.1.0", state: "framing" },
    deliverables,
    toReview: functional.toReview,
  };
}

/** `functional.reviewGroups` over the demo, as the operation filters and pages it. */
function reviewGroups(
  items: ReturnType<typeof proposals>,
  input: { group?: string; query?: string; page?: number },
) {
  const fold = (text: string) =>
    text
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const words = fold(input.query ?? "");
  const asked =
    input.group === undefined && words === ""
      ? []
      : items.filter(
          (item) =>
            (input.group === undefined || item.group === input.group) &&
            [item.id, item.title, item.summary].some((text) => fold(text).includes(words)),
        );
  const page = Math.min(input.page ?? 1, Math.max(1, Math.ceil(asked.length / 10)));
  return {
    version: "0.1.0",
    proposedAt: thisMorning(),
    ...countsOf(items),
    accepted: items.filter((item) => item.state === "accepted").length,
    modified: items.filter((item) => item.state === "modified").length,
    canAccept: true,
    groups: GROUPS.map(([id, title, description]) => ({
      id,
      title,
      description,
      ...countsOf(items.filter((item) => item.group === id)),
    })),
    items: asked.slice((page - 1) * 10, page * 10).map((item) => ({ ...item, kind: "new" })),
    itemTotal: asked.length,
    page,
  };
}

/** The host given, answering the Review's operations, and Functional's for the Review, from the demo. */
export function withDemoReview(host: ModuleHost, mid: boolean): ModuleHost {
  const items = proposals(mid);
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) => {
      const answer = (value: unknown) => Promise.resolve(value as Output);
      if (operation === "review.overview") return answer(overview(mid, items));
      if (operation === "functional.reviewGroups")
        return answer(reviewGroups(items, input as object));
      if (operation === "functional.acceptGroup") {
        const { group } = input as { group: string };
        const waiting = items.filter((item) => item.group === group && item.state === "to_review");
        for (const item of waiting) item.state = "accepted";
        const title = GROUPS.find(([id]) => id === group)?.[1] ?? group;
        return answer({ group: title, accepted: waiting.length });
      }
      return host.call<Output>(operation, input);
    },
  };
}
