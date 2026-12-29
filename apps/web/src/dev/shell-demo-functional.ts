import type { ModuleHost } from "@koklo/shell";
import type { ChatMessage } from "../koklo/use-koklo-chat.ts";

/**
 * The Functional spec for /dev/shell (`?open=functional`): nothing written yet (boards FinCadrageVide and, from its
 * "Propose with Koklo" button, FinCadrageProposer), with `&spec=writing` Koklo at work, four groups out of six (board
 * FinCadrageEcriture), with `&spec=frozen` the same groups frozen for v0.1.0 (FinCadrageFige, KO-407), with
 * `&spec=written` the demo's six groups and their features, proposed by Koklo and still to review (boards
 * FinCadrageEssentiel, FinCadrageGroupe, FinCadrageFonctionnalite), or with `&spec=reviewed` all of them reviewed, ready
 * to freeze (FinRelecturePret, KO-504), or with `&spec=versions` v0.1.0 signed, v0.2.0 and v0.3.0 beside it, F-020's
 * change planned for v0.2.0 (boards FinParFonctionnelToutes, FinParFonctionnelV2, FinParGroupe, FinParFicheModif,
 * FinParFicheV2, KO-604). The host answers the module's reads
 * from this data, filters and pages included; there is no API.
 */
export type DemoSpec = "empty" | "writing" | "written" | "reviewed" | "frozen" | "versions";
export const GROUPS = [
  [
    "prestations",
    "Prestations",
    "Ce que le salon propose, avec la durée et le prix.",
    [
      ["Voir les prestations", "La liste des coupes, couleurs et soins du salon.", 2],
      ["Voir la durée et le prix", "Chaque prestation affiche sa durée et son prix.", 2],
      ["Filtrer par type", "Coupe, couleur ou soin, en un geste.", 2],
    ],
  ],
  [
    "reservation",
    "Réservation d’un créneau",
    "De la semaine affichée au rendez-vous confirmé.",
    [
      ["Voir les créneaux libres", "La semaine en cours, créneau par créneau.", 3],
      ["Choisir un créneau", "Un clic réserve le créneau pendant 10 minutes.", 3],
      ["Choisir une employée", "Facultatif : sinon, la première libre.", 2],
      ["Réserver sans compte", "Nom, téléphone et e-mail suffisent.", 4],
      ["Recevoir la confirmation", "Un e-mail avec la date, l’heure et l’adresse.", 3],
      ["Annuler depuis l’e-mail", "Un lien suffit, sans se connecter.", 3],
      ["Déplacer un rendez-vous", "Vers un autre créneau libre de la semaine.", 3],
      ["Garder le créneau pendant le paiement", "Personne d’autre ne peut le prendre.", 2],
      ["Ajouter à son agenda", "Un fichier pour l’agenda du téléphone.", 2],
      ["Réserver pour une autre personne", "Pour un enfant ou une proche.", 2],
      ["Choisir plusieurs prestations", "Coupe et couleur dans le même rendez-vous.", 3],
      ["Voir ses prochains rendez-vous", "Depuis le lien de l’e-mail.", 2],
    ],
  ],
  [
    "paiement",
    "Paiement de l’acompte",
    "L’acompte de 10 €, le reçu et le remboursement.",
    [
      [
        "Payer un acompte",
        "Elle paie 10 € en réservant ; la somme est déduite du prix au salon.",
        5,
      ],
      ["Recevoir un reçu", "Par e-mail, juste après le paiement.", 2],
      ["Être remboursée", "Si elle annule plus de 24 h avant.", 3],
      ["Libérer le créneau sans paiement", "Au bout de 10 minutes.", 2],
    ],
  ],
  [
    "rappels",
    "Rappels",
    "Ce qui évite les rendez-vous oubliés.",
    [
      ["Recevoir un rappel par SMS", "La veille à 18 h, avec l’heure et l’adresse.", 3],
      ["Recevoir un rappel par e-mail", "Pour celles qui n’ont pas donné de téléphone.", 2],
      ["Ne plus recevoir de rappels", "Un lien dans chaque rappel.", 2],
    ],
  ],
  [
    "agenda",
    "Agenda du salon",
    "Ce que l’équipe du salon voit et règle.",
    [
      ["Voir les rendez-vous du jour", "Par employée, heure par heure.", 3],
      ["Bloquer des créneaux", "Une pause, une formation, un jour fermé.", 3],
      ["Marquer une absence", "La cliente n’est pas venue : l’acompte est gardé.", 2],
      ["Imprimer la semaine", "Une page par jour.", 1],
    ],
  ],
  [
    "connexion",
    "Connexion de l’équipe du salon",
    "Qui entre dans l’espace du salon, et comment.",
    [
      ["Se connecter avec un lien par e-mail", "Sans mot de passe à retenir.", 3],
      ["Gérer les accès des employées", "La gérante ajoute ou retire une employée.", 3],
    ],
  ],
] as const;

/** F-016's criteria, as the boards draw them (FinCadrageFonctionnalite, FinRelectureProposition). */
export const DEPOSIT = [
  "Le montant de l’acompte s’affiche avant le paiement.",
  "Le paiement passe par Stripe : aucune carte n’est enregistrée chez nous.",
  "Sans paiement réussi, le créneau est libéré au bout de 10 minutes.",
  "La cliente reçoit un reçu par e-mail.",
  "Annulée plus de 24 h avant, la réservation est remboursée.",
];

function features() {
  let number = 0;
  return GROUPS.flatMap(([group, , , lines]) =>
    lines.map(([title, summary, criteriaCount]) => {
      number += 1;
      const id = `F-${String(number).padStart(3, "0")}`;
      const state = "to_review" as const;
      return { id, group, title, summary, criteriaCount, plannedFor: "0.1.0", state };
    }),
  );
}

const VERSIONS = [
  { number: "0.1.0", current: true, signed: false },
  { number: "0.2.0", current: false, signed: false },
];
const versionsOf = (spec: DemoSpec) =>
  VERSIONS.map((version) => ({ ...version, frozen: spec === "frozen" && version.current }));

/** How many groups the run that is writing has finished. */
const WRITTEN_WHILE_WRITING = 4;

function writingRun() {
  return {
    id: "demo-run",
    mode: "essential",
    status: "writing",
    ideaVersion: 1,
    groups: GROUPS.map(([, title, description, lines], index) => ({
      title,
      description,
      state:
        index < WRITTEN_WHILE_WRITING
          ? "written"
          : index === WRITTEN_WHILE_WRITING
            ? "writing"
            : "waiting",
      featureCount: index < WRITTEN_WHILE_WRITING ? lines.length : 0,
    })),
    written: WRITTEN_WHILE_WRITING,
    questions: [],
    errorKey: null,
    conversationId: null,
  };
}

/** The groups and features the versions boards add (KO-604): Fidélité in v0.2.0, two features for v0.3.0. */
const LOYALTY = ["fidelite", "Fidélité", "Ce qui fait revenir les clientes."] as const;
const LATER = [
  {
    id: "F-029",
    group: "fidelite",
    title: "Gagner des points de fidélité",
    summary: "Un point par rendez-vous, une remise au dixième.",
    criteriaCount: 3,
    plannedFor: "0.2.0",
  },
  {
    id: "F-030",
    group: "prestations",
    title: "Voir les nouveautés du salon",
    summary: "Les prestations ajoutées ce mois-ci.",
    criteriaCount: 2,
    plannedFor: "0.3.0",
  },
  {
    id: "F-031",
    group: "paiement",
    title: "Payer en plusieurs fois",
    summary: "Pour les prestations de plus de 100 €.",
    criteriaCount: 2,
    plannedFor: "0.3.0",
  },
];
/** F-020 as the boards draw it, and its change planned for v0.2.0 (FinParFicheModif). */
const SMS = [
  "La veille à 18 h, avec l’heure et l’adresse.",
  "Ça marche aussi sur téléphone.",
  "Un message clair s’affiche en cas d’erreur.",
];
const SMS_CHANGE = "Le SMS commence par le prénom de la cliente.";
const LOYALTY_CRITERIA = [
  "Chaque rendez-vous honoré rapporte un point.",
  "Au dixième point, la remise s’applique toute seule.",
  "La cliente voit ses points dans l’e-mail de confirmation.",
];
/** v0.1.0 signed and in construction, v0.2.0 in framing, v0.3.0 at the ideas. */
const VERSIONED = [
  { number: "0.1.0", current: true, signed: true, frozen: false },
  { number: "0.2.0", current: false, signed: false, frozen: false },
  { number: "0.3.0", current: false, signed: false, frozen: false },
];

/** `functional.list` of `&spec=versions`: what is new in a version and what it modifies, groups of other versions left out. */
function versionedList(input: {
  group?: string;
  version?: string;
  page?: number;
  pageSize?: number;
}) {
  const version =
    input.version === undefined || input.version === "all" || input.version === "current"
      ? null
      : input.version;
  const all = [
    ...features().map((feature) => ({
      ...feature,
      evolvedIn: feature.id === "F-020" ? ["0.2.0"] : [],
    })),
    ...LATER.map((feature) => ({ ...feature, evolvedIn: [] as string[] })),
  ].map((feature) => ({
    ...feature,
    state: feature.plannedFor === "0.1.0" ? "frozen" : "written",
  }));
  const shown = all
    .filter(
      (feature) =>
        version === null || feature.plannedFor === version || feature.evolvedIn.includes(version),
    )
    .map((feature) =>
      version !== null && feature.plannedFor !== version
        ? { ...feature, state: "written" }
        : feature,
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  const matching = shown.filter((feature) => !input.group || feature.group === input.group);
  const size = input.pageSize ?? 10;
  const page = Math.min(input.page ?? 1, Math.max(1, Math.ceil(matching.length / (size || 1))));
  const groups = [...GROUPS.map(([id, title, description]) => [id, title, description]), LOYALTY]
    .map(([id, title, description]) => {
      const own = shown.filter((feature) => feature.group === id);
      return {
        id,
        title,
        description,
        version: 1,
        featureCount: own.length,
        criteriaCount: own.reduce((sum, feature) => sum + feature.criteriaCount, 0),
        state: own.every((feature) => feature.state === "frozen") ? "frozen" : "written",
        locked: all.some((feature) => feature.group === id && feature.plannedFor === "0.1.0"),
      };
    })
    .filter((group) => group.featureCount > 0 || group.id === input.group);
  return {
    canWrite: true,
    versions: VERSIONED,
    version,
    groups,
    features: matching.slice((page - 1) * size, page * size),
    total: matching.length,
    toReview: 0,
    proposal: null,
    page,
    pageSize: size,
  };
}

/** `functional.get` of `&spec=versions`: F-020 signed with its change for v0.2.0, F-029 planned for v0.2.0. */
function versionedGet(id: string, at: string | undefined) {
  const later = LATER.find((feature) => feature.id === id);
  const line = later ?? features().find((feature) => feature.id === id) ?? features()[0];
  if (!line) throw new Error("no demo feature");
  const texts =
    id === "F-020"
      ? at === "0.2.0"
        ? [SMS[0] as string, SMS_CHANGE, SMS[2] as string]
        : SMS
      : id === "F-029"
        ? LOYALTY_CRITERIA
        : Array.from({ length: line.criteriaCount }, () => line.summary);
  const changed = id === "F-020" && at === "0.2.0";
  return {
    canWrite: true,
    versions: VERSIONED,
    state: line.plannedFor === "0.1.0" && !changed ? "frozen" : "written",
    at: changed ? "0.2.0" : null,
    changes: id === "F-020" ? [{ version: "0.2.0", line: SMS_CHANGE, revision: 1 }] : [],
    plannable: line.plannedFor === "0.3.0" ? [] : id === "F-020" ? ["0.3.0"] : ["0.3.0"],
    feature: {
      id: line.id,
      group: line.group,
      title: line.title,
      summary: line.summary,
      plannedFor: line.plannedFor,
      description: "",
      criteria: texts.map((text, index) => ({ id: `C${index + 1}`, text })),
      nextCriterion: texts.length + 1,
      addedIn: "0.1.0",
      source: { page: "besoin", version: 1 },
      proposedBy: null,
      reviewed: null,
      proposedWhy: null,
      version: 1,
    },
  };
}

/** `functional.list` over the demo, as the operation filters and pages it. */
function list(
  spec: DemoSpec,
  input: { group?: string; version?: string; page?: number; pageSize?: number },
) {
  const version =
    input.version === "current"
      ? "0.1.0"
      : input.version === "all"
        ? null
        : (input.version ?? null);
  const frozen = spec === "frozen";
  const reviewed = spec === "reviewed";
  const done = GROUPS.slice(
    0,
    spec === "written" || reviewed || frozen
      ? GROUPS.length
      : spec === "writing"
        ? WRITTEN_WHILE_WRITING
        : 0,
  );
  const shown = features().filter(
    (feature) =>
      done.some(([id]) => id === feature.group) &&
      (version === null || feature.plannedFor === version),
  );
  const matching = shown.filter((feature) => !input.group || feature.group === input.group);
  const size = input.pageSize ?? 10;
  const page = Math.min(input.page ?? 1, Math.max(1, Math.ceil(matching.length / (size || 1))));
  const groups = done.map(([id, title, description]) => {
    const own = shown.filter((feature) => feature.group === id);
    return {
      id,
      title,
      description,
      version: 1,
      featureCount: own.length,
      criteriaCount: own.reduce((sum, feature) => sum + feature.criteriaCount, 0),
      state: frozen ? "frozen" : own.length === 0 ? "empty" : reviewed ? "reviewed" : "to_review",
      locked: frozen,
    };
  });
  return {
    canWrite: true,
    versions: versionsOf(spec),
    version,
    groups,
    features: matching
      .slice((page - 1) * size, page * size)
      .map((feature) =>
        frozen || reviewed ? { ...feature, state: frozen ? "frozen" : "written" } : feature,
      ),
    total: matching.length,
    toReview: frozen || reviewed ? 0 : shown.length,
    proposal: spec === "writing" ? writingRun() : null,
    page,
    pageSize: size,
  };
}

/** `functional.search` over the demo: titles and summaries, the text the demo features have. */
function search({ query, page = 1 }: { query: string; page?: number }) {
  const fold = (text: string) =>
    text
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const found = features().filter((feature) =>
    [feature.id, feature.title, feature.summary].some((text) => fold(text).includes(fold(query))),
  );
  return {
    features: found.slice((page - 1) * 10, page * 10).map((feature) => ({
      ...feature,
      groupTitle: GROUPS.find(([id]) => id === feature.group)?.[1] ?? feature.group,
    })),
    total: found.length,
    groupCount: new Set(found.map((feature) => feature.group)).size,
    page,
  };
}

/** `functional.get` over the demo: F-016 has its criteria, the others their summary. */
function get(id: string, spec: DemoSpec) {
  const line = features().find((feature) => feature.id === id) ?? features()[0];
  if (!line) throw new Error("no demo feature");
  const texts =
    line.id === "F-016" ? DEPOSIT : Array.from({ length: line.criteriaCount }, () => line.summary);
  const { state, criteriaCount, ...feature } = line;
  return {
    canWrite: true,
    versions: versionsOf(spec),
    state: spec === "frozen" ? "frozen" : spec === "reviewed" ? "written" : state,
    feature: {
      ...feature,
      description: "",
      criteria: texts.map((text, index) => ({ id: `C${index + 1}`, text })),
      nextCriterion: texts.length + 1,
      addedIn: "0.1.0",
      source: { page: "besoin", version: 1 },
      version: 1,
    },
  };
}

/** A published idea long enough for the dialog to announce what the board does (30 features in 6 groups, 80). */
const PUBLISHED_IDEA = {
  published: { version: 1 },
  pages: [{ contentMd: "Réserver en ligne au salon. ".repeat(40) }],
};

/** The host given, answering the Functional module's reads from the demo. */
export function withDemoFunctional(
  host: ModuleHost,
  spec: DemoSpec,
  /** The window shown is the Functional one: the published idea it reads is the demo's. */
  open = false,
): ModuleHost {
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) => {
      const answer = (value: unknown) => Promise.resolve(value as Output);
      if (operation === "functional.list") {
        return answer(
          spec === "versions" ? versionedList(input as object) : list(spec, input as object),
        );
      }
      if (operation === "functional.search") return answer(search(input as { query: string }));
      if (open && operation === "idea.get") return answer(PUBLISHED_IDEA);
      if (operation === "functional.get") {
        const asked = input as { feature: string; at?: string };
        return answer(
          spec === "versions" ? versionedGet(asked.feature, asked.at) : get(asked.feature, spec),
        );
      }
      return host.call<Output>(operation, input);
    },
  };
}

/** The conversation of the written demo, as the worker leaves it. */
export const demoProposalMessages: ChatMessage[] = [
  {
    id: "demo-asked",
    role: "user",
    parts: [{ type: "text", text: "Propose l’essentiel du Fonctionnel" }],
  },
  {
    id: "demo-done",
    role: "assistant",
    parts: [
      {
        type: "text",
        text: "C’est fait : 6 groupes, 28 fonctionnalités et 72 critères, tirés de l’idée publiée. Tout est à relire. J’ai laissé de côté la liste d’attente, les avis clients et le paiement complet en ligne. Je vais plus loin ?",
      },
      { type: "data-functional-next", data: { runId: "demo-run" } },
    ],
  },
] as ChatMessage[];
