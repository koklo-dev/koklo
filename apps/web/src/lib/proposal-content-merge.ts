export type Content = Record<string, unknown>;

/**
 * Contenu corrigé d'une proposition (TK-115m) : les champs que le formulaire porte prennent sa saisie, les autres
 * restent ceux de l'agent. Un champ porté et vidé quitte le contenu ; une liste vidée reste une liste (plusieurs sont
 * obligatoires au schéma).
 */
export function mergeContent(original: Content, saved: Content, keys: readonly string[]): Content {
  const next: Content = { ...original };
  for (const key of keys) {
    const value = saved[key];
    if (value !== undefined && value !== "") next[key] = value;
    else if (Array.isArray(original[key])) next[key] = [];
    else delete next[key];
  }
  return next;
}

/** Les champs d'une opération de création, sans son type. */
export function fieldsOfOperation(operation: object | null): Content {
  if (!operation) return {};
  const { kind: _kind, ...fields } = operation as Content;
  return fields;
}

export const str = (value: unknown): string => (typeof value === "string" ? value : "");
export const strings = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).filter((item): item is string => typeof item === "string");
export const records = (value: unknown): Content[] =>
  (Array.isArray(value) ? value : []).filter(
    (item): item is Content => typeof item === "object" && item !== null,
  );

interface Criterion {
  label: string;
  estimate?: boolean;
  values: string[];
}

/** Valeur d'une case que personne n'a remplie (option ou critère ajouté à la main). */
export const UNKNOWN_VALUE = "—";

/** Critères d'un choix : les valeurs suivent le nom de leur option, comme à l'enregistrement d'un choix (B719). */
export function criteriaOf(
  original: Content,
  labels: readonly string[],
  options: readonly string[],
): Criterion[] {
  const before = records(original.criteria) as unknown as Criterion[];
  const known = strings(original.options);
  return labels.map((label) => {
    const old = before.find((criterion) => criterion.label === label);
    return {
      label,
      ...(old?.estimate === undefined ? {} : { estimate: old.estimate }),
      values: options.map((option) => old?.values[known.indexOf(option)] ?? UNKNOWN_VALUE),
    };
  });
}
