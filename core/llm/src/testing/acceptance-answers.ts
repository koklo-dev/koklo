/**
 * The simulated answers of the Acceptance module (sprint 10) for the salon: the client's trials (KO-1002), computed
 * from the signed groups it lists, the class Koklo proposes for a return (KO-1007), read from the client's words, and
 * the release notes (KO-1008), one plain sentence per group.
 */

/** Words of the Acceptance module's instructions, by proposal. */
export const TRIALS_INSTRUCTIONS_MARK = "You write the few trials the client plays";
export const CLASS_INSTRUCTIONS_MARK = "You propose the class of a return";
export const NOTES_INSTRUCTIONS_MARK = "You write the release notes of a version";

/** Every JSON value a prompt's text holds: the envelope of the framed data and each source it frames. */
function valuesOf(text: string): unknown[] {
  const found: unknown[] = [];
  const parse = (candidate: string) => {
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      return undefined;
    }
  };
  const walk = (value: unknown): void => {
    if (value === undefined) return;
    found.push(value);
    if (typeof value === "string") {
      // A framed source sits between `<<<DATA n ...>>>` and `<<<END n ...>>>` markers.
      for (const part of value.split(/<<<(?:DATA|END)[^>]*>>>/)) {
        const trimmed = part.trim();
        if (trimmed.startsWith("{") || trimmed.startsWith("[")) walk(parse(trimmed));
      }
    } else if (Array.isArray(value)) value.forEach(walk);
    else if (value !== null && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(parse(text) ?? text);
  return found;
}

interface GroupFact {
  readonly group: string;
  readonly title: string;
  readonly description?: string;
  readonly features: readonly {
    id: string;
    title: string;
    summary?: string;
    criteria?: readonly string[];
  }[];
}

const isGroups = (value: unknown): value is GroupFact[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every(
    (item) =>
      item !== null &&
      typeof item === "object" &&
      typeof (item as GroupFact).group === "string" &&
      Array.isArray((item as GroupFact).features),
  );

/** One trial per group, from its first feature: what she does, and what should happen from its criteria. */
export function trialsAnswer(text: string): unknown {
  const groups = valuesOf(text).find(isGroups) ?? [];
  return {
    trials: groups.flatMap((group) => {
      const feature = group.features[0];
      if (!feature) return [];
      return [
        {
          group: group.group,
          features: [feature.id],
          title: feature.title.slice(0, 80),
          steps: ["Ouvrez la version de test.", `Essayez : ${feature.title.toLowerCase()}.`],
          expected: (feature.criteria ?? []).slice(0, 2).map((line) => line.slice(0, 200)),
          minutes: 3,
        },
      ];
    }),
  };
}

interface ReturnFact {
  readonly return: { readonly title: string; readonly words: string };
}

const isReturn = (value: unknown): value is ReturnFact =>
  value !== null &&
  typeof value === "object" &&
  typeof (value as ReturnFact).return === "object" &&
  (value as ReturnFact).return !== null;

/** A wish (`J’aimerais`, `pouvoir choisir`) is a change request; a time or amount that differs blocks; else minor. */
export function classAnswer(text: string): unknown {
  const fact = valuesOf(text).find(isReturn);
  const words = `${fact?.return.title ?? ""} ${fact?.return.words ?? ""}`;
  if (/aimerais|voudrais|pouvoir|serait bien|ajouter/i.test(words)) {
    return {
      class: "change",
      reason:
        "Ce n’était pas dans la version validée. Ce n’est pas un problème du site : l’envie part dans la version suivante sans bloquer la mise en ligne.",
    };
  }
  if (/pas à |au lieu de|n’arrive pas|ne marche pas|erreur|bloqu/i.test(words)) {
    return {
      class: "blocking",
      reason:
        "Ce qui devait se passer ne se passe pas : c’est un critère validé de la version. La mise en ligne attend la correction.",
    };
  }
  return {
    class: "minor",
    reason:
      "Ça marche, mais moins bien que prévu. Aucun critère validé n’échoue : la correction ne bloque pas la mise en ligne.",
  };
}

const isClient = (value: unknown): value is { client: string | null } =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).length === 1 &&
  "client" in value;

/** One sentence per group, from its description (else what its features let her do), for the client and her team. */
export function notesAnswer(text: string): unknown {
  const values = valuesOf(text);
  const groups = values.find(isGroups) ?? [];
  const client = values.find(isClient)?.client ?? null;
  return {
    audience: client ? `${client} et son équipe` : "vous et votre équipe",
    lines: groups.map((group) => {
      const titles = group.features.map((feature) => feature.title.toLowerCase());
      const said = group.description?.trim() || `Vous pouvez maintenant : ${titles.join(", ")}.`;
      return { group: group.group, text: said.slice(0, 200) };
    }),
  };
}
