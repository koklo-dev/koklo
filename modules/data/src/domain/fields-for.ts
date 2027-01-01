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

/** `Rendez-vous`, `rendez_vous` and `rendez vous` are one name. */
const plain = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[\s_-]+/g, " ")
    .trim();

/**
 * The tables and fields a list of names speaks of (`data.fieldsFor`): a table by its id or title gives all its fields,
 * `table.field` one field, a field name alone that field in every table that holds it. Tables keep their order, fields
 * the table's order; a name that matches nothing is in `unknown`. Pure.
 */
export function fieldsFor(
  tables: readonly (StoredTable & { readonly id: string; readonly title: string })[],
  names: readonly string[],
): { tables: PickedTable[]; unknown: string[] } {
  const wanted = new Map<string, Set<string> | "all">();
  const unknown: string[] = [];
  const want = (table: string, field?: string) => {
    const kept = wanted.get(table);
    if (kept === "all") return;
    if (field === undefined) wanted.set(table, "all");
    else wanted.set(table, new Set([...(kept ?? []), field]));
  };
  for (const name of names) {
    const [tablePart, fieldPart] = name.includes(".") ? name.split(".", 2) : [name, undefined];
    const table = tables.find(
      (item) =>
        plain(item.id) === plain(tablePart ?? "") || plain(item.title) === plain(tablePart ?? ""),
    );
    if (table && fieldPart === undefined) {
      want(table.id);
      continue;
    }
    if (table && fieldPart !== undefined) {
      const field = tableFields(table).find((item) => item.name === fieldPart.trim());
      if (field) want(table.id, field.name);
      else unknown.push(name);
      continue;
    }
    const holding =
      fieldPart === undefined
        ? tables.filter((item) => tableFields(item).some((field) => field.name === name))
        : [];
    if (holding.length === 0) unknown.push(name);
    for (const item of holding) want(item.id, name);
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
    unknown,
  };
}
