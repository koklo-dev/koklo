/**
 * The campaign's search, pure (KO-1004): its groups, features, scenarios and the client's trials found by number or by
 * words, accents and case aside, each with the page that opens it.
 */
import { trialKey } from "./proposal.ts";

/** `Réservation` and `reservation` alike. */
export const normalized = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** The window's pages a result opens. */
export const groupPath = (id: string): string => `/group/${encodeURIComponent(id)}`;
export const featurePath = (id: string): string => `/feature/${id}`;

export interface FoundCheck {
  readonly kind: "group" | "feature" | "scenario" | "trial";
  readonly id: string;
  readonly title: string;
  readonly params: Record<string, string>;
  readonly path: string;
}

interface Facts {
  readonly groups: readonly {
    readonly id: string;
    readonly title: string;
    readonly features?: readonly { readonly id: string; readonly title: string }[];
  }[];
  readonly scenarios: readonly {
    readonly scenarioId: string;
    readonly featureId: string;
    readonly text: string;
    readonly groupId: string;
  }[];
  readonly trials: readonly {
    readonly number: number;
    readonly title: string;
    readonly groupId: string;
  }[];
}

/** What matches the query: groups, then features, then scenarios, then trials, each in the campaign's order. */
export function findChecks(query: string, facts: Facts): FoundCheck[] {
  const wanted = normalized(query);
  if (!wanted) return [];
  const hit = (...texts: string[]) => texts.some((text) => normalized(text).includes(wanted));
  const groupTitle = (id: string) => facts.groups.find((group) => group.id === id)?.title ?? id;
  const found: FoundCheck[] = [];
  for (const group of facts.groups) {
    if (hit(group.title)) {
      found.push({
        kind: "group",
        id: group.id,
        title: group.title,
        params: {},
        path: groupPath(group.id),
      });
    }
  }
  for (const group of facts.groups) {
    for (const feature of group.features ?? []) {
      if (!hit(feature.id, feature.title)) continue;
      found.push({
        kind: "feature",
        id: feature.id,
        title: feature.title,
        params: { feature: feature.id, group: group.title },
        path: featurePath(feature.id),
      });
    }
  }
  for (const scenario of facts.scenarios) {
    if (!hit(scenario.scenarioId, scenario.text)) continue;
    found.push({
      kind: "scenario",
      id: scenario.scenarioId,
      title: scenario.text,
      params: { scenario: scenario.scenarioId, feature: scenario.featureId },
      path: featurePath(scenario.featureId),
    });
  }
  for (const trial of facts.trials) {
    const key = trialKey(trial.number);
    if (!hit(key, trial.title)) continue;
    found.push({
      kind: "trial",
      id: key,
      title: trial.title,
      params: { trial: key, group: groupTitle(trial.groupId) },
      path: groupPath(trial.groupId),
    });
  }
  return found;
}
