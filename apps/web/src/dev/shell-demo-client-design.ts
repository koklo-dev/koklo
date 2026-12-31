import type { ModuleHost } from "@koklo/shell";

/**
 * What Marie reads of the design system on /dev/shell?who=marie (KO-703): `&design=sent`, the charte Awa sent her on 4
 * February, to validate; `&design=change`, the change she asked for the next morning, which waits for the team;
 * `&design=validated`, the charte she validated on 5 February. There is no API: the host answers `design.clientSystem`
 * from this data, and a validation or a request holds until the page is reloaded. No board draws her side (the sprint's
 * decision): the page follows her other pages.
 */
export type ClientDesignDemo = "sent" | "change" | "validated";

export const clientDesignDemoOf = (value: string | null): ClientDesignDemo | null =>
  value === "sent" || value === "change" || value === "validated" ? value : null;

const SENT = { at: "2027-02-04T11:00:00.000Z", by: "Awa Diallo" };
const VALIDATED_AT = "2027-02-05T10:00:00.000Z";
const CHANGE = {
  id: "00000000-0000-4000-8000-000000000703",
  text: "Le rose poudré est un peu pâle : pouvez-vous le rendre plus soutenu ?",
  at: "2027-02-05T08:30:00.000Z",
  author: "Marie Lefèvre",
  mine: true,
  open: true,
};

/** The charte of board FinDesignPropositionAcceptee, in her words: names, usages, the two fonts, the components. */
const SYSTEM = {
  colors: [
    { name: "Prune", value: "#4A2545", usage: "Repris du logo du salon" },
    { name: "Rose poudré", value: "#F3D9D6", usage: "Fonds de sélection" },
    { name: "Crème", value: "#FBF6F1", usage: "Fond des pages" },
    { name: "Or", value: "#C08A3E", usage: "Petits détails" },
    { name: "Encre", value: "#1D1B1F", usage: "Texte" },
  ],
  typography: {
    titles: { font: "Fraunces", fallback: "Georgia", weight: 400 },
    text: { font: "Inter", fallback: "system-ui", weight: 400 },
    sample: { title: "Choisissez un créneau", text: "Coupe femme · 45 min · 38 €" },
  },
  components: [
    { name: "Bouton principal", role: "L’action de l’écran" },
    { name: "Bouton secondaire", role: "Une action de plus, moins forte" },
    { name: "Champ de saisie", role: "Ce que la cliente écrit" },
    { name: "Case à cocher", role: "Accepter, recevoir un rappel" },
    { name: "Puce de jour", role: "Le jour du rendez-vous" },
    { name: "Bouton d’heure", role: "Un créneau libre" },
    { name: "Barre d’étapes", role: "Où en est la réservation" },
    { name: "Carte de prestation", role: "Une prestation, sa durée, son prix" },
  ],
};

/** Answers `design.clientSystem`, `design.validateSystem` and `design.requestSystemChange` in memory. */
export function withDemoClientDesign(host: ModuleHost, demo: ClientDesignDemo | null): ModuleHost {
  if (!demo) return host;
  let validatedAt: string | null = demo === "validated" ? VALIDATED_AT : null;
  let change: typeof CHANGE | null = demo === "change" ? CHANGE : null;
  const read = () => {
    const waiting = change !== null && validatedAt === null;
    return {
      state: validatedAt ? "validated" : waiting ? "change_requested" : "to_validate",
      sent: SENT,
      validated: validatedAt ? { at: validatedAt, by: "Marie Lefèvre", mine: true } : null,
      canValidate: validatedAt === null,
      canRequest: validatedAt === null && !waiting,
      agency: { name: "Atelier Lumière", elide: "yes" },
      system: SYSTEM,
      changes: change ? [change] : [],
    };
  };
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) => {
      if (operation === "design.clientSystem") return Promise.resolve(read() as Output);
      if (operation === "design.validateSystem") {
        validatedAt = new Date().toISOString();
        return Promise.resolve({ validatedAt } as Output);
      }
      if (operation === "design.requestSystemChange") {
        const at = new Date().toISOString();
        change = { ...CHANGE, text: (input as { text: string }).text, at };
        return Promise.resolve({ id: CHANGE.id, at } as Output);
      }
      return host.call<Output>(operation, input);
    },
  };
}
