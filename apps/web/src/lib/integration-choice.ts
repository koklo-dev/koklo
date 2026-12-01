/**
 * TK-115i : une intégration externe d'un environnement et le choix de la stack qui la couvre ne sont reliés par aucun
 * champ de la spec. Le rapprochement se fait sur les noms, et seulement quand un seul choix convient : l'intégration
 * nomme le produit retenu, ou tous ses mots utiles sont dans le rôle du choix.
 */
export interface LinkableChoice {
  specId: string;
  role: string;
  status: "open" | "chosen";
  choice?: string | undefined;
}

/** Mots qui ne distinguent aucun service d'un autre. */
const GENERIC = new Set(
  ["de", "des", "du", "la", "le", "les", "un", "une", "et", "ou", "en", "au", "aux", "pour"].concat(
    ["service", "externe", "fournisseur", "prestataire", "outil", "plateforme", "solution"],
  ),
);

/** Mots utiles, sans accents ni pluriel ; « e-mail », « email » et « courriel » valent « mail ». */
function wordsOf(text: string): Set<string> {
  const plain = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\be-?mails?\b|\bcourriels?\b/g, "mail");
  const words = plain.split(/[^a-z0-9]+/).map((word) => word.replace(/(?<=\w{3})s$/, ""));
  return new Set(words.filter((word) => word.length > 1 && !GENERIC.has(word)));
}

const within = (words: Set<string>, others: Set<string>): boolean =>
  words.size > 0 && [...words].every((word) => others.has(word));

const only = <T>(found: readonly T[]): T | undefined => (found.length === 1 ? found[0] : undefined);

export function integrationChoiceOf<C extends LinkableChoice>(
  service: string,
  choices: readonly C[],
): C | undefined {
  const wanted = wordsOf(service);
  const named = choices.filter((c) => c.choice !== undefined && within(wordsOf(c.choice), wanted));
  if (named.length > 0) return only(named);
  return only(choices.filter((c) => within(wanted, wordsOf(c.role))));
}
