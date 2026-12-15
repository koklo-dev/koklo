import type { DataCategory, SecurityData, Threat } from "../entities/index.ts";

/**
 * State of the threats and blockers of the Security sign-off (TK-117, B795, B804, B813). Pure functions, shared by
 * the API (guard of "Valider") and the worker.
 */

/** Model table (v1 or v2 format): only its identifier and the names of its fields count here. */
export interface ModelTable {
  readonly id: string;
  readonly champs: readonly { readonly nom: string }[];
}

export type ThreatState = "todo" | "ok";

/** A threat without a mitigation is "to be handled". */
export const threatStateOf = ({ parades }: { readonly parades: readonly string[] }): ThreatState =>
  parades.length === 0 ? "todo" : "ok";

const PERSONAL: readonly DataCategory[] = ["personnelle", "contact", "sensible"];

/** Data about a person: it requires a retention period and carries ASVS level 2 (A6). */
export const isPersonalData = (category: DataCategory): boolean => PERSONAL.includes(category);

const tableSlug = (id: string): string => id.replace(/^T-/, "");
const fieldsOf = (table: ModelTable): string[] =>
  table.champs.map((field) => `${tableSlug(table.id)}.${field.nom}`);

/** All the model's fields, `<table slug>.<field>`. */
export const modelFields = (tables: readonly ModelTable[]): string[] => tables.flatMap(fieldsOf);

/** Model fields absent from every entry (only the entries' fields count). */
export function unclassifiedFields(
  data: { readonly donnees: readonly { readonly champs: readonly string[] }[] } | undefined,
  tables: readonly ModelTable[],
): string[] {
  const classified = new Set<string>(data?.donnees.flatMap((entry) => entry.champs));
  return modelFields(tables).filter((field) => !classified.has(field));
}

/** Entries about a person without an entered duration, named by their first field; a suggestion does not count. */
export const undecidedEntries = (data: Pick<SecurityData, "donnees"> | undefined): string[] =>
  (data?.donnees ?? [])
    .filter((entry) => isPersonalData(entry.categorie) && entry.conservation === undefined)
    .map((entry) => entry.champs[0] as string);

export interface SecurityBlockers {
  /** High-severity threats without a mitigation. */
  readonly openHighThreats: readonly string[];
  readonly unclassified: readonly string[];
  readonly undecided: readonly string[];
}

export interface SecurityBlockerFacts {
  readonly threats: readonly Pick<Threat, "id" | "gravite" | "parades">[];
  readonly data: Pick<SecurityData, "donnees"> | undefined;
  readonly tables: readonly ModelTable[];
}

export const securityBlockers = ({
  threats,
  data,
  tables,
}: SecurityBlockerFacts): SecurityBlockers => ({
  openHighThreats: threats
    .filter((threat) => threat.gravite === "elevee" && threatStateOf(threat) === "todo")
    .map((threat) => threat.id),
  unclassified: unclassifiedFields(data, tables),
  undecided: undecidedEntries(data),
});

export type SecurityBlockerReason = "threats_open" | "data_unclassified";

/** Reason for refusing "Valider": the threats first, then the data; `undefined`: nothing blocks. */
export function blockerReasonOf(blockers: SecurityBlockers): SecurityBlockerReason | undefined {
  if (blockers.openHighThreats.length > 0) return "threats_open";
  const data = blockers.unclassified.length + blockers.undecided.length;
  return data > 0 ? "data_unclassified" : undefined;
}

/** A table entered alone is expanded into its current fields; the rest is kept, without duplicates (B795). */
export function expandDataFields(refs: readonly string[], tables: readonly ModelTable[]): string[] {
  const byName = new Map(tables.map((table) => [tableSlug(table.id), fieldsOf(table)]));
  return [...new Set(refs.flatMap((ref) => byName.get(tableSlug(ref)) ?? [ref]))];
}
