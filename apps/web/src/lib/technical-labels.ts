import type { SpecDeliverable, StackSummary, TechnicalEnvironments } from "@koklo/contract";
import { formatCount, type IconName, iconNameOr, type PillTone } from "@koklo/ui";

/** Libellés de la page Technique (TK-115, maquette 14) : un seul endroit pour les phrases et les vocabulaires. */
export const TECHNICAL_TITLE = "Cahier technique";
export const TECHNICAL_READY_TITLE = "L'agent peut proposer le cahier technique";
export const TECHNICAL_READY_TEXT =
  "À partir de l'architecture validée : un choix technique par composant avec ses alternatives, les opérations de l'API, les exigences non fonctionnelles mesurables et les environnements. Vous relisez tout avant que rien n'entre dans la spec.";
export const TECHNICAL_GENERATING =
  "L'agent rédige le cahier technique : la stack d'abord, puis les opérations de l'API zone par zone et les exigences. Les premières propositions arrivent avant la fin. Vous pouvez quitter la page.";
export const TECHNICAL_ERROR_TITLE = "Impossible de charger le cahier technique";
export const TECHNICAL_DIALOG_SUBTITLE = "Cahier technique";
export const TECHNICAL_DIALOG_PLACEHOLDER = "ex. « compare trois fournisseurs SMS français »";

export const STACK_LAYERS = ["applications", "services", "data", "external", "operations"] as const;
export const STACK_LAYER_LABELS: Record<StackSummary["layer"], string> = {
  applications: "Applications",
  services: "Services et API",
  data: "Données",
  external: "Services externes",
  operations: "Hébergement et exploitation",
};
export const STACK_NOTE =
  "Un choix par rôle de l'architecture · les produits ne sont nommés qu'ici";
export const STACK_SEARCH_LABEL = "Rechercher un choix technique";
export const STACK_NOUN = { one: "choix", other: "choix", masculine: true };
export const CHOICE_SAVED = "Choix enregistré";
export const ENVIRONMENT_SAVED = "Environnement enregistré";
export const OPEN_CHOICE = "À trancher";

/** Sélection groupée des choix à trancher (TK-115d). */
export const BULK_TITLE = "Trancher plusieurs choix";
export const BULK_BODY_LABEL = "Choix à trancher";
export const BULK_INTRO =
  "Cochez les choix à trancher ensemble : ils sont enregistrés en une seule version de la spec. L'option recommandée est présélectionnée.";
export const BULK_ALL = "Tout sélectionner";
export const BULK_FILE = "tech/stack/";
export const BULK_COMMIT_NOTE = "un seul commit à l'enregistrement";
export const RECOMMENDED = "Recommandé";
/** Relecture d'un choix (TK-115e). */
export const REVIEW_CHOICE = "Option retenue";
export const REVIEW_CHOICE_LATER = "À trancher plus tard";
export const REVIEW_CHOICE_HINT =
  "« Accepter » enregistre l'option cochée. En groupe, chaque choix garde la sienne, la recommandée par défaut.";
export const BULK_NO_PICK = "Choisissez une option : sans elle, ce choix ne sera pas enregistré.";
export const BULK_NOTHING = "Cochez au moins un choix avec son option.";
export const BULK_BUSY = "Un enregistrement est en cours.";
export const BULK_BEHIND = "La liste se met à jour après la dernière écriture.";
export const BULK_LOADING = "Chargement des choix à trancher…";
export const BULK_ERROR = "Impossible de charger les choix à trancher";
export const BULK_EMPTY_TITLE = "Aucun choix à trancher";
export const BULK_EMPTY_TEXT = "Tous les choix de cette version sont tranchés.";
export const bulkSubtitle = (total: number): string =>
  `Cahier technique · ${total} choix à trancher`;
export const bulkLayerText = (layer: string): string => `Toute la couche ${layer}`;
export const bulkOptionsLabel = (role: string): string => `Option pour ${role}`;
export const bulkCountText = (count: number, total: number): string =>
  `${count} à enregistrer sur ${total}`;
export const bulkSaveLabel = (count: number): string => `Enregistrer ${count} choix`;
export const bulkOverflowText = (over: number): string =>
  `200 choix au plus par enregistrement : décochez-en ${over}.`;
export const goneChoicesText = (count: number): string =>
  count > 1
    ? `${count} choix cochés ne sont plus à trancher : ils ne seront pas enregistrés.`
    : `${count} choix coché n'est plus à trancher : il ne sera pas enregistré.`;
/** « 1 choix enregistré », « 3 choix enregistrés » : annonce, avis et toast d'un lot. */
export const stackSavedText = (count: number): string =>
  `${count} choix enregistré${count > 1 ? "s" : ""}`;

/** « queue » n'existe pas dans le jeu Material : « lists » (DESIGN.md §5.23). */
export const stackIconOf = (icon: string | undefined): IconName =>
  iconNameOr(icon === "queue" ? "lists" : icon, "layers");

const SHOWN_COMPONENTS = 3;

/** « Pour C-portail, C-api +2 » ou « Pour toute l'équipe » (maquette 14 l.569). */
export function forTextOf(components: readonly string[]): string {
  if (components.length === 0) return "Pour toute l'équipe";
  const shown = components.slice(0, SHOWN_COMPONENTS).join(", ");
  const more = components.length - SHOWN_COMPONENTS;
  return `Pour ${shown}${more > 0 ? ` +${more}` : ""}`;
}

const COUNT_WORDS = ["zéro", "une", "deux", "trois", "quatre", "cinq", "six", "sept", "huit"];

/** Encadré d'un choix ouvert (maquette 14 l.198), avec le nombre réel d'options. */
export function openChoiceText(options: number): string {
  const count = COUNT_WORDS[options] ?? String(options);
  return `Choix à faire avant la validation du cahier technique. L'agent a comparé ${count} options ; choisissez-en une ou demandez une autre comparaison.`;
}

export const DATA_LABELS = {
  sample: "Jeux d'exemple",
  anonymized: "Copie anonymisée",
  real: "Réelles",
} as const;
export const DEPLOYMENT_LABELS = {
  merge: "À chaque fusion sur main",
  version: "Sur validation d'une version",
  manual: "Manuel",
} as const;

export const INTEGRATION_PILLS: Record<
  TechnicalEnvironments["integrations"][number]["status"],
  { label: string; tone: PillTone }
> = {
  to_choose: { label: "À trancher", tone: "warning" },
  account_to_create: { label: "Compte à créer", tone: "soft" },
  configured: { label: "Configuré", tone: "success" },
  connected: { label: "Connecté", tone: "success" },
};

/** Sous une intégration reliée à un choix de la stack (TK-115i). */
export const INTEGRATION_CHOSEN = "Choisi dans la stack :";
export const INTEGRATION_OPEN = "À trancher dans la stack";

type Environment = TechnicalEnvironments["environments"][number];

const FIXED_ROWS: ReadonlyArray<{
  label: string;
  mono?: boolean;
  value: (environment: Environment) => string | undefined;
}> = [
  { label: "Adresse", mono: true, value: (e) => e.address },
  { label: "Hébergement", value: (e) => e.hosting },
  { label: "Base", value: (e) => e.database },
  { label: "Données", value: (e) => DATA_LABELS[e.data] },
  { label: "Déploiement", value: (e) => e.deployment && DEPLOYMENT_LABELS[e.deployment] },
];

/** Lignes du tableau (maquette 14 l.676) : les cinq rubriques, les lignes libres, puis l'accès. */
export function environmentRowsOf(environments: readonly Environment[]) {
  const extras = [...new Set(environments.flatMap((e) => e.extras.map((extra) => extra.label)))];
  return [
    ...FIXED_ROWS.map(({ label, mono, value }) => ({
      label,
      mono: mono ?? false,
      values: environments.map(value),
    })),
    ...extras.map((label) => ({
      label,
      mono: false,
      values: environments.map((e) => e.extras.find((extra) => extra.label === label)?.value),
    })),
    { label: "Accès", mono: false, values: environments.map((e) => e.access) },
  ];
}

type StaleChange = NonNullable<SpecDeliverable["staleTechnical"]>["changes"][number];

const CHANGE_WORDS = {
  added: "ajouté",
  removed: "retiré",
  changed: "modifié",
  accepted: "accepté",
} as const;

/** « Composant C-avis ajouté, ADR-006 acceptée. » (maquette 14 l.125) : l'accord suit la nature de l'élément. */
export function staleChangesText(changes: readonly StaleChange[]): string {
  const parts = changes.map(({ id, change }) => {
    const decision = id.startsWith("ADR-");
    return `${decision ? "" : "Composant "}${id} ${CHANGE_WORDS[change]}${decision ? "e" : ""}`;
  });
  return parts.length > 0 ? `${parts.join(", ")}.` : "";
}

export const STALE_LEAD = "L'architecture a changé depuis la validation";
/** Agent fermé tant que l'architecture n'est pas revalidée (B745). */
export const STALE_CLOSED_TEXT = "Revalidez l'architecture pour relancer l'agent.";

export const DOC_ACTIONS = [
  {
    icon: "edit_note",
    label: "Rédiger les sections à rédiger",
    mode: "complete",
    instruction: "Rédiger les sections à rédiger du cahier technique",
  },
  {
    icon: "fact_check",
    label: "Vérifier la cohérence avec la stack et les exigences",
    mode: "complete",
    instruction: "Vérifier la cohérence du document avec la stack et les exigences",
  },
  {
    icon: "summarize",
    label: "Résumer pour le client",
    mode: "complete",
    instruction: "Résumer le document en langage simple pour le client",
  },
] as const;

// --- Vue client (maquette 14 l.131-136, l.800) ---
export const CLIENT_STATUS = "Validé par l'équipe";
export const CLIENT_LEAD = "Lecture seule.";
const READONLY_BASE =
  "Le cahier technique décrit les outils, l'hébergement et les garanties du produit (rapidité, sécurité, données personnelles). Il est validé par l'équipe ;";
export const CLIENT_COMMENT_TEXT = `${READONLY_BASE} vous pouvez le lire et poser vos questions en commentaire.`;
export const CLIENT_PLAIN_TEXT = `${READONLY_BASE} vous pouvez le lire.`;
export const CLIENT_NOT_VALIDATED_TITLE =
  "Le cahier technique est en cours de validation par l'équipe";
export const CLIENT_NOT_VALIDATED_TEXT =
  "Il apparaîtra ici, en lecture seule, dès que l'équipe l'aura validé.";
export const CLIENT_ERROR_TEXT = "Le cahier technique n'a pas pu être lu. Réessayez.";
export const CLIENT_QUESTION_HELP = "Une question sur cette section ? L'équipe vous répond ici.";

const plural = (count: number, one: string, other: string): string =>
  `${formatCount(count)} ${count >= 2 ? other : one}`;

export interface TechnicalCounts {
  choices: number;
  operations: number;
  requirements: number;
  environments: number;
}

/** « 24 choix · 132 opérations · 28 exigences · 3 environnements » (maquette 14 l.775). */
export const countsText = (counts: TechnicalCounts): string =>
  [
    `${formatCount(counts.choices)} choix`,
    plural(counts.operations, "opération", "opérations"),
    plural(counts.requirements, "exigence", "exigences"),
    plural(counts.environments, "environnement", "environnements"),
  ].join(" · ");

export const clientSummaryOf = (counts: TechnicalCounts): string =>
  `${countsText(counts)} · lecture seule`;

const COMMENT_NOUNS = {
  stack: "le choix",
  tech_section: "la section",
  operation: "l'opération",
} as const;
/** Cibles uniques du livrable : pas de nom à citer. */
const COMMENT_TITLES = {
  environments: "Commenter les environnements",
  requirements: "Commenter les exigences",
} as const;

export type TechnicalCommentKind = keyof typeof COMMENT_NOUNS | keyof typeof COMMENT_TITLES;

export const commentTitleFor = (kind: TechnicalCommentKind, name: string): string =>
  kind === "environments" || kind === "requirements"
    ? COMMENT_TITLES[kind]
    : `Commenter ${COMMENT_NOUNS[kind]} « ${name} »`;

/** Relecture des choix enregistrés à trancher (TK-115f). */
export const reviewChoicesLabel = (count: number): string => `Relire ${count} choix à trancher`;
export const choicesSummary = (counts: { total: number; accepted: number; pending: number }) =>
  ` · ${counts.total} choix à trancher · ${counts.accepted} ${
    counts.accepted >= 2 ? "acceptés" : "accepté"
  } · ${counts.pending} à relire`;
export const acceptChoicesText = (count: number): string => `Accepter les ${count} recommandés`;
export const CHOICES_HINT =
  "« Accepter » retient l'option cochée ; « Rejeter » laisse le choix à trancher.";
export const CHOICES_NO_OPTION = "Cochez une option avant d'accepter ce choix.";
