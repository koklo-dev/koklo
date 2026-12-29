import type { ModuleHost } from "@koklo/shell";

/**
 * What Marie reads of the Functional spec on /dev/shell?who=marie&stage=validation (KO-507): the boards' six groups of
 * v0.1.0, sent by Awa on 7 February, four validated on the 8th, "Rappels" with a change asked (KO-508's state) and
 * "Agenda du salon" left to validate (boards FinMarieValider, FinMarieValiderGroupe, FinMarieGroupeListe,
 * FinMarieFonctionnalite, FinMarieValiderSombre). There is no API: the host answers `functional.clientSpec` from this
 * data, and a validation holds until the page is reloaded.
 */
const VALIDATED_AT = "2027-02-08T10:00:00.000Z";

const feature = (title: string, summary: string, checks: number | readonly string[]) => ({
  title,
  summary,
  criteria:
    typeof checks === "number"
      ? Array.from({ length: checks }, (_, index) => `${title} : point ${index + 1}.`)
      : [...checks],
});

const GROUPS = [
  {
    id: "prestations",
    title: "Prestations",
    description: "Ce que le salon propose, avec la durée et le prix.",
    validated: true,
    features: [
      feature("Voir les prestations", "Avec la durée et le prix de chacune.", 2),
      feature("Choisir une prestation", "Coupe, couleur, soin.", 3),
      feature("Voir qui la fait", "Le prénom de l’employée.", 1),
    ],
  },
  {
    id: "reservation",
    title: "Réservation d’un créneau",
    description: "De la semaine affichée au rendez-vous confirmé.",
    validated: true,
    features: [
      "Voir la semaine",
      "Choisir un jour",
      "Choisir une heure",
      "Choisir une employée",
      "Voir les créneaux libres",
      "Réserver sans compte",
      "Donner son téléphone",
      "Confirmer le rendez-vous",
      "Recevoir la confirmation",
      "Annuler un rendez-vous",
      "Déplacer un rendez-vous",
      "Réserver pour un enfant",
    ].map((title, index) => feature(title, "Depuis son téléphone.", (index % 3) + 1)),
  },
  {
    id: "paiement",
    title: "Paiement de l’acompte",
    description: "L’acompte de 10 €, le reçu et le remboursement.",
    validated: true,
    features: [
      feature(
        "Payer un acompte",
        "Elle paie 10 € en réservant ; la somme est déduite du prix au salon.",
        [
          "Le montant de l’acompte s’affiche avant le paiement.",
          "Le paiement passe par Stripe : aucune carte n’est enregistrée chez nous.",
          "Sans paiement réussi, le créneau est libéré au bout de 10 minutes.",
          "La cliente reçoit un reçu par e-mail.",
          "Annulée plus de 24 h avant, la réservation est remboursée.",
        ],
      ),
      feature("Recevoir un reçu", "Par e-mail, juste après le paiement.", 2),
      feature("Être remboursée", "Si elle annule plus de 24 h avant.", 3),
      feature("Libérer le créneau sans paiement", "Au bout de 10 minutes.", 2),
    ],
  },
  {
    id: "rappels",
    title: "Rappels",
    description: "Ce qui évite les rendez-vous oubliés.",
    validated: false,
    changeRequested: true,
    features: [
      feature("Recevoir un rappel par SMS", "La veille à 18 h, avec l’heure et l’adresse.", 3),
      feature("Recevoir un rappel par e-mail", "Pour celles qui n’ont pas donné de téléphone.", 2),
      feature("Ne plus recevoir de rappels", "Un lien dans chaque rappel.", 2),
    ],
  },
  {
    id: "agenda",
    title: "Agenda du salon",
    description: "Ce que l’équipe du salon voit et règle.",
    validated: false,
    features: [
      feature("Voir les rendez-vous du jour", "Par employée, heure par heure.", 3),
      feature("Bloquer des créneaux", "Une pause, une formation, un jour fermé.", 3),
      feature("Marquer une absence", "La cliente n’est pas venue : l’acompte est gardé.", 2),
      feature("Imprimer la semaine", "Une page par jour.", 1),
    ],
  },
  {
    id: "connexion",
    title: "Connexion de l’équipe du salon",
    description: "Qui entre dans l’espace du salon, et comment.",
    validated: true,
    features: [
      feature("Se connecter", "Avec son adresse e-mail.", 2),
      feature("Inviter une employée", "Marie ajoute son équipe.", 2),
    ],
  },
] as const;

function specOf(validated: ReadonlySet<string>) {
  return {
    version: "0.1.0",
    state: "with_client",
    submitted: { at: "2027-02-07T09:30:00.000Z", by: "Awa" },
    canValidate: true,
    groups: GROUPS.map(({ validated: done, features, ...group }) => {
      const isValidated = done || validated.has(group.id);
      return {
        id: group.id,
        title: group.title,
        description: group.description,
        state: isValidated
          ? "validated"
          : "changeRequested" in group && group.changeRequested
            ? "change_requested"
            : "to_validate",
        validated: isValidated ? { at: VALIDATED_AT, by: "Marie Lefèvre", mine: true } : null,
        features,
      };
    }),
  };
}

/** The host given, answering the client's spec and her validations from the demo. */
export function withDemoClientSpec(host: ModuleHost): ModuleHost {
  const validated = new Set<string>();
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) => {
      if (operation === "functional.clientSpec")
        return Promise.resolve(specOf(validated) as Output);
      if (operation === "functional.validateGroup") {
        const group = (input as { group: string }).group;
        validated.add(group);
        const title = GROUPS.find((item) => item.id === group)?.title ?? group;
        return Promise.resolve({
          version: "0.1.0",
          group: { id: group, title },
          validatedAt: new Date().toISOString(),
        } as Output);
      }
      return host.call<Output>(operation, input);
    },
  };
}
