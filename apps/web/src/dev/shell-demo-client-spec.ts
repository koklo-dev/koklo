import type { ModuleHost } from "@koklo/shell";

/**
 * What Marie reads of the Functional spec on /dev/shell?who=marie&stage=validation (KO-507): the boards' six groups of
 * v0.1.0, sent by Awa on 7 February, four validated on the 8th, "Rappels" with the change she asked and Awa's answer
 * (KO-508) and "Agenda du salon" left to validate (boards FinMarieValider, FinMarieValiderGroupe, FinMarieGroupeListe,
 * FinMarieFonctionnalite, FinMarieValiderSombre, FinMarieChangement, FinMarieReponse). There is no API: the host answers
 * `functional.clientSpec` from this data, and a validation or a request holds until the page is reloaded. With
 * `&spec=signable` (KO-605) every group is validated and she may sign (boards FinMarieToutValide, FinMarieSigner): her
 * signature holds until the page is reloaded too. With `&spec=signed` (KO-609) she signed v0.1.0 on 9 February and
 * "Paiement de l’acompte" has a feature planned after it (board FinParMarieSombre).
 */
const VALIDATED_AT = "2027-02-08T10:00:00.000Z";

/** Her request on the Rappels and Awa's answer, both on 8 February (board FinMarieReponse). */
const RAPPELS_CHANGE = {
  id: "00000000-0000-4000-8000-000000000508",
  part: { id: "rappels", title: "Rappels" },
  item: null,
  text: "J’aimerais que le SMS commence par le prénom de la cliente.",
  at: "2027-02-08T09:10:00.000Z",
  author: "Marie Lefèvre",
  mine: true,
  answer: {
    text: "Bonne idée. On l’ajoute à la version suivante pour ne pas retarder la mise en ligne. Vous pouvez valider le groupe tel qu’il est.",
    at: "2027-02-08T11:20:00.000Z",
    by: "Awa Diallo",
  },
};

/** What "Paiement de l’acompte" has planned after her signed version (board FinParMarieSombre). */
const PAIEMENT_LATER = [
  {
    title: "Payer en plusieurs fois",
    summary: "Pour les prestations de plus de 100 €.",
    when: "next",
  },
];

/** When she signed v0.1.0 with `&spec=signed` (board FinParMarieSombre). */
const SIGNED_AT = "2027-02-09T10:00:00.000Z";

/** What the Rappels have planned after her version: her request, noted for the next one. */
const RAPPELS_LATER = [
  {
    title: "Le prénom de la cliente dans le SMS",
    summary: "Votre demande sur « Recevoir un rappel par SMS »",
    when: "next",
  },
];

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

type Asked = { group: string; feature?: number; text: string };

/** What v0.2.0 already holds, as the signing dialog says it (board FinMarieSigner). */
const NEXT = { version: "0.2.0", items: ["Le prénom dans le SMS", "la fidélité"] };

function specOf(
  validated: ReadonlySet<string>,
  asked: readonly Asked[],
  signing: {
    readonly signable: boolean;
    readonly signedAt: string | null;
    readonly paymentLater?: boolean;
  },
) {
  const all =
    signing.signable || GROUPS.every((group) => group.validated || validated.has(group.id));
  const signed = signing.signedAt !== null;
  return {
    version: "0.1.0",
    state: signed ? "validated" : "with_client",
    submitted: { at: "2027-02-07T09:30:00.000Z", by: "Awa" },
    canValidate: !signed,
    canRequest: !signed,
    canSign: all && !signed,
    signature: signed ? { at: signing.signedAt, by: "Marie Lefèvre" } : null,
    next: all && !signed ? NEXT : null,
    agency: { name: "Atelier Lumière", elide: "yes" },
    groups: GROUPS.map(({ validated: done, features, ...group }) => {
      const isValidated = done || validated.has(group.id) || signing.signable;
      const changes = [
        ...(group.id === "rappels" ? [RAPPELS_CHANGE] : []),
        ...asked
          .filter((request) => request.group === group.id)
          .map((request, index) => ({
            id: `00000000-0000-4000-8000-00000000060${index}`,
            part: { id: group.id, title: group.title },
            item:
              request.feature === undefined ? null : (features[request.feature - 1]?.title ?? null),
            text: request.text,
            at: new Date().toISOString(),
            author: "Marie Lefèvre",
            mine: true,
            answer: null,
          })),
      ];
      return {
        id: group.id,
        title: group.title,
        description: group.description,
        state: isValidated ? "validated" : changes.length > 0 ? "change_requested" : "to_validate",
        validated: isValidated ? { at: VALIDATED_AT, by: "Marie Lefèvre", mine: true } : null,
        features,
        changes,
        later:
          group.id === "rappels"
            ? RAPPELS_LATER
            : group.id === "paiement" && signing.paymentLater
              ? PAIEMENT_LATER
              : [],
      };
    }),
  };
}

/**
 * `&spec=next` (KO-608, boards FinMarieCeQuiChange, FinMarieCeQuiChangeBureau, FinMarieCeQuiChangeSombre): v0.1.0 signed
 * and live, v0.2.0 handed to her with three changes, the new deposit amount validated, the loyalty card and the first
 * name in the SMS waiting for her. What did not change stays validated by her signature of v0.1.0.
 */
const NEXT_SIGNED_AT = "2027-02-09T10:00:00.000Z";
const FP = (letter: string) => letter.repeat(64);

const NEXT_CHANGES = [
  {
    kind: "new",
    group: { id: "fidelite", title: "Fidélité" },
    feature: 1,
    title: "Une carte de fidélité",
    text: "Au bout de 10 rendez-vous, votre cliente a une prestation offerte. Elle voit où elle en est dans son e-mail de confirmation.",
    instead: null,
    where: "new_group",
    requestedAt: null,
    fingerprint: FP("a"),
  },
  {
    kind: "modified",
    group: { id: "rappels", title: "Rappels" },
    feature: 1,
    title: "Le SMS de rappel dit le prénom",
    text: "Bonjour Inès, rendez-vous demain à 10 h 30…",
    instead: "Rappel : rendez-vous demain…",
    where: "requested",
    requestedAt: "2027-02-08T09:10:00.000Z",
    fingerprint: FP("b"),
  },
  {
    kind: "new",
    group: { id: "paiement", title: "Paiement de l’acompte" },
    feature: 5,
    title: "Vous choisissez le montant de l’acompte",
    text: "Entre 0 et 30 €, prestation par prestation. Aujourd’hui, c’est 10 € pour tout.",
    instead: null,
    where: "group",
    requestedAt: null,
    fingerprint: FP("c"),
  },
] as const;

function nextSpecOf(validated: ReadonlySet<string>) {
  const cards = NEXT_CHANGES.map((card) => ({
    ...card,
    state:
      card.group.id === "paiement" || validated.has(card.group.id) ? "validated" : "to_validate",
  }));
  const done = (id: string) =>
    cards.every((card) => card.group.id !== id || card.state === "validated");
  const groups = [
    ...GROUPS.map(({ validated: _, features, ...group }) => ({
      ...group,
      features:
        group.id === "rappels"
          ? [
              feature(
                "Le SMS de rappel dit le prénom",
                "La veille à 18 h, avec l’heure et l’adresse.",
                ["La veille à 18 h.", "« Bonjour Inès, rendez-vous demain à 10 h 30… »"],
              ),
              ...features.slice(1),
            ]
          : group.id === "paiement"
            ? [
                ...features,
                feature(
                  "Vous choisissez le montant de l’acompte",
                  "Entre 0 et 30 €, prestation par prestation.",
                  2,
                ),
              ]
            : features,
    })),
    {
      id: "fidelite",
      title: "Fidélité",
      description: "Ce qui fait revenir les clientes.",
      features: [
        feature("Une carte de fidélité", "Au bout de 10 rendez-vous, une prestation offerte.", 3),
      ],
    },
  ].map((group) => ({
    ...group,
    state: done(group.id) ? "validated" : "to_validate",
    validated: done(group.id) ? { at: NEXT_SIGNED_AT, by: "Marie Lefèvre", mine: true } : null,
    changes: [],
    later: [],
  }));
  const all = cards.every((card) => card.state === "validated");
  return {
    version: "0.2.0",
    state: "with_client",
    submitted: { at: "2027-03-10T09:30:00.000Z", by: "Awa" },
    canValidate: true,
    canRequest: true,
    canSign: all,
    signature: null,
    next: null,
    agency: { name: "Atelier Lumière", elide: "yes" },
    groups,
    whatChanges: {
      live: true,
      total: cards.length,
      validated: cards.filter((card) => card.state === "validated").length,
      changes: cards,
    },
  };
}

/** The host given, answering the client's spec and her validations from the demo. */
export function withDemoClientSpec(
  host: ModuleHost,
  mode: "signable" | "signed" | "next" | null = null,
): ModuleHost {
  const signable = mode === "signable" || mode === "signed";
  const paymentLater = mode === "signed";
  const validated = new Set<string>();
  const asked: Asked[] = [];
  let signedAt: string | null = mode === "signed" ? SIGNED_AT : null;
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) => {
      if (operation === "functional.clientSpec" && mode === "next")
        return Promise.resolve(nextSpecOf(validated) as Output);
      if (operation === "functional.validateChange") {
        const change = input as { group: string };
        validated.add(change.group);
        return Promise.resolve({ version: "0.2.0" } as Output);
      }
      if (operation === "functional.clientSpec")
        return Promise.resolve(
          specOf(validated, asked, { signable, signedAt, paymentLater }) as Output,
        );
      if (operation === "projects.get")
        return Promise.resolve({ name: "Portail de réservation" } as Output);
      if (operation === "versions.approve") {
        signedAt = new Date().toISOString();
        return Promise.resolve({ version: "0.1.0", state: "validated", at: signedAt } as Output);
      }
      if (operation === "functional.requestChange") {
        const request = input as Asked;
        asked.push({
          group: request.group,
          text: request.text.trim(),
          ...(request.feature === undefined ? {} : { feature: request.feature }),
        });
        return Promise.resolve({ id: "demo", version: "0.1.0" } as Output);
      }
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
