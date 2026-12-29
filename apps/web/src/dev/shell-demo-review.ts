import { calendarDateIn, zonedInstant } from "@koklo/kit/time";
import type { ModuleHost } from "@koklo/shell";
import { DEPOSIT, GROUPS } from "./shell-demo-functional.ts";

/**
 * The Review for /dev/shell (`?open=review`, KO-501, KO-502): Koklo proposed the demo's 28 features this morning and 8
 * were reviewed, Prestations and five of Réservation d’un créneau (boards FinRelecture, FinRelectureFonctionnel,
 * FinRelectureGroupe), or with `&review=mid` all 28 are reviewed, one of them modified, and Architecture is set aside
 * (FinRelectureAccueilMilieu, FinRelectureFin). Only the Functional spec takes part in the review in sprint 5: the other
 * deliverables have nothing to review. `Accepter les N` accepts in the demo, until the page is reloaded. A proposal's
 * page (KO-503, FinRelectureProposition) reads, accepts, modifies and sets aside the demo's proposals the same way.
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

/** Why Koklo proposed what it did, as the board says it for F-016; the others were proposed before Koklo said why. */
const REASONS: Readonly<Record<string, string>> = {
  "F-016":
    "L’idée dit : « Un rendez-vous sur cinq n’est pas honoré. » Un petit acompte engage la cliente sans la décourager : c’est la réponse la plus simple.",
  "F-017": "Après un paiement, la cliente attend une preuve : le reçu évite un appel au salon.",
};

/** The demo's proposals, numbered as the Functional demo numbers its features. */
function proposals(mid: boolean) {
  let number = 0;
  return GROUPS.flatMap(([group, , , lines]) =>
    lines.map(([title, summary, criteriaCount]) => {
      number += 1;
      const id = `F-${String(number).padStart(3, "0")}`;
      const reviewed = mid || group === "prestations" || (group === "reservation" && number <= 8);
      const state: State = !reviewed ? "to_review" : mid && number === 6 ? "modified" : "accepted";
      const texts: readonly string[] =
        id === "F-016" ? DEPOSIT : Array.from({ length: criteriaCount }, () => summary);
      return {
        id,
        group,
        title: title as string,
        summary: summary as string,
        state,
        criteria: texts.map((text, index) => ({ id: `C${index + 1}`, text })),
        plannedFor: "0.1.0" as string | null,
        version: 1,
      };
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
    proposal: id === "functional" ? "functional.reviewProposal" : null,
    acceptProposal: id === "functional" ? "functional.acceptProposed" : null,
    dismissProposal: id === "functional" ? "functional.dismissProposed" : null,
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
    items: asked.slice((page - 1) * 10, page * 10).map(({ id, group, title, summary, state }) => ({
      id,
      group,
      title,
      summary,
      state,
      kind: "new",
    })),
    itemTotal: asked.length,
    page,
  };
}

/** `functional.reviewProposal` over the demo: the proposal whole, its group's proposals, the open versions. */
function reviewProposal(items: ReturnType<typeof proposals>, id: string) {
  const item = items.find((found) => found.id === id);
  if (!item) return Promise.reject(new Error(`No feature ${id} in the demo`));
  const group = GROUPS.find(([key]) => key === item.group);
  return Promise.resolve({
    version: "0.1.0",
    canWrite: true,
    proposal: {
      id: item.id,
      title: item.title,
      summary: item.summary,
      criteria: item.criteria,
      nextCriterion: item.criteria.length + 1,
      plannedFor: item.plannedFor,
      kind: "new",
      state: item.state,
      reason: REASONS[item.id] ?? null,
      baseVersion: item.version,
    },
    group: { id: item.group, title: group?.[1] ?? item.group },
    siblings: items
      .filter((other) => other.group === item.group)
      .map((other) => ({ id: other.id, state: other.state })),
    versions: [
      { number: "0.1.0", current: true },
      { number: "0.2.0", current: false },
    ],
  });
}

interface Accepting {
  readonly proposal: string;
  readonly plannedFor?: string | null;
  readonly title?: string;
  readonly summary?: string;
  readonly criteria?: readonly { readonly id?: string; readonly text: string }[];
}

/** `functional.acceptProposed` over the demo: what the person changed makes it modified. */
function acceptProposed(items: ReturnType<typeof proposals>, input: Accepting) {
  const item = items.find((found) => found.id === input.proposal);
  if (!item) throw new Error(`No feature ${input.proposal} in the demo`);
  const before = JSON.stringify([item.title, item.summary, item.criteria]);
  if (input.title !== undefined) item.title = input.title;
  if (input.summary !== undefined) item.summary = input.summary;
  if (input.criteria) {
    let next = item.criteria.length + 1;
    item.criteria = input.criteria.map((criterion) => ({
      id: criterion.id ?? `C${next++}`,
      text: criterion.text,
    }));
  }
  if (input.plannedFor !== undefined) item.plannedFor = input.plannedFor;
  item.state =
    before === JSON.stringify([item.title, item.summary, item.criteria]) ? "accepted" : "modified";
  item.version += 1;
  return {
    id: item.id,
    title: item.title,
    plannedFor: item.plannedFor,
    reviewed: item.state,
    version: item.version,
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
      if (operation === "functional.reviewProposal")
        return reviewProposal(items, (input as { proposal: string }).proposal) as Promise<Output>;
      if (operation === "functional.acceptProposed")
        return answer(acceptProposed(items, input as Accepting));
      if (operation === "functional.dismissProposed") {
        const { proposal } = input as { proposal: string };
        const at = items.findIndex((item) => item.id === proposal);
        const [gone] = items.splice(at, 1);
        return answer({ id: proposal, title: gone?.title ?? proposal, group: gone?.group ?? "" });
      }
      return host.call<Output>(operation, input);
    },
  };
}
