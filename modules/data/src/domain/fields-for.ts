import { DATA_FIELD_TYPES, type DataFieldType, type StoredTable, tableFields } from "./tables.ts";

export { DATA_FIELD_TYPES };

export interface PickedField {
  readonly name: string;
  readonly type: DataFieldType;
  readonly required: boolean;
  readonly note: string | null;
  readonly reference: string | null;
  readonly personal: boolean;
}

export interface PickedTable {
  readonly id: string;
  readonly title: string;
  readonly role: string;
  readonly fields: PickedField[];
}

/** What one name given resolved to: its table and the fields it speaks of, in the table's order. */
export interface PickedName {
  readonly name: string;
  readonly table: string;
  readonly fields: string[];
}

/** `Rendez-vous`, `rendez_vous` and `rendez vous` are one name; so are `début` and `debut`. */
const plain = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")
    .trim();

/**
 * A table's name said in the singular or the plural: `Créneau` is `creneaux`, `Employée` is `employees` (a screen's
 * sheet names an entity, `Créneau.début`, where Data names its table; KO-1311). Each word loses a final `s` or `x`.
 */
const singular = (value: string) =>
  plain(value)
    .split(" ")
    .map((word) => (word.length > 3 ? word.replace(/[sx]$/, "") : word))
    .join(" ");

const sameTable = (name: string, table: { readonly id: string; readonly title: string }) =>
  plain(table.id) === plain(name) ||
  plain(table.title) === plain(name) ||
  singular(table.id) === singular(name) ||
  singular(table.title) === singular(name);

/**
 * The tables and fields a list of names speaks of (`data.fieldsFor`): a table by its id or title gives all its fields,
 * `table.field` one field, a field name alone that field in every table that holds it. Tables keep their order, fields
 * the table's order; `matched` says, name by name in the order given, what each resolved to; a name that matches
 * nothing is in `unknown`. Accents, case, `_` and spaces do not count, and a table may be named in the singular
 * (`Créneau.début` is `creneaux.debut`, KO-1311). Pure.
 */
export function fieldsFor(
  tables: readonly (StoredTable & { readonly id: string; readonly title: string })[],
  names: readonly string[],
): { tables: PickedTable[]; matched: PickedName[]; unknown: string[] } {
  const wanted = new Map<string, Set<string> | "all">();
  const unknown: string[] = [];
  const matched: PickedName[] = [];
  const want = (table: string, field?: string) => {
    const kept = wanted.get(table);
    if (kept === "all") return;
    if (field === undefined) wanted.set(table, "all");
    else wanted.set(table, new Set([...(kept ?? []), field]));
  };
  for (const name of names) {
    const [tablePart, fieldPart] = name.includes(".") ? name.split(".", 2) : [name, undefined];
    const table =
      tables.find(
        (item) =>
          plain(item.id) === plain(tablePart ?? "") || plain(item.title) === plain(tablePart ?? ""),
      ) ?? tables.find((item) => sameTable(tablePart ?? "", item));
    if (table && fieldPart === undefined) {
      want(table.id);
      matched.push({
        name,
        table: table.id,
        fields: tableFields(table).map((field) => field.name),
      });
      continue;
    }
    if (table && fieldPart !== undefined) {
      const fields = tableFields(table);
      const field =
        fields.find((item) => item.name === fieldPart.trim()) ??
        fields.find((item) => plain(item.name) === plain(fieldPart));
      if (field) {
        want(table.id, field.name);
        matched.push({ name, table: table.id, fields: [field.name] });
      } else unknown.push(name);
      continue;
    }
    const holding =
      fieldPart === undefined
        ? tables.flatMap((item) => {
            const field = tableFields(item).find((one) => plain(one.name) === plain(name));
            return field ? [{ table: item.id, field: field.name }] : [];
          })
        : [];
    if (holding.length === 0) unknown.push(name);
    for (const item of holding) {
      want(item.table, item.field);
      matched.push({ name, table: item.table, fields: [item.field] });
    }
  }
  return {
    tables: tables.flatMap((table) => {
      const kept = wanted.get(table.id);
      if (kept === undefined) return [];
      return [
        {
          id: table.id,
          title: table.title,
          role: table.role ?? "",
          fields: tableFields(table)
            .filter((field) => kept === "all" || kept.has(field.name))
            .map((field) => ({
              name: field.name,
              type: field.type,
              required: field.required === true,
              note: field.note ?? null,
              reference: field.reference ?? null,
              personal: field.personal === true,
            })),
        },
      ];
    }),
    matched,
    unknown,
  };
}
