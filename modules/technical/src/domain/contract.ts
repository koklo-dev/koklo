import { methodOf, pathOf } from "./operations.ts";

/**
 * The contract of an operation (KO-1309): the oRPC route with its zod input and output, generated from the operation's
 * sheet and the Data deliverable's fields, so the coding agent never guesses an input. Pure: the same sheet and the same
 * tables give the same code.
 */

/** A field of a Data table, as `data.fieldsFor` gives it. */
export interface ContractDataField {
  readonly name: string;
  readonly type: string;
  readonly required?: boolean;
  /** The table it points to: a reference is a uuid. */
  readonly reference?: string | null;
  /** An enum's values. */
  readonly values?: readonly string[] | null;
  /** A text's longest length. */
  readonly max?: number | null;
}

/** A Data table: its id (`rendez_vous`) and its fields. */
export interface ContractTable {
  readonly id: string;
  readonly fields: readonly ContractDataField[];
}

/** An input or output field of the operation's sheet. */
export interface ContractSheetField {
  readonly name: string;
  /** The Data field it carries, `<table>.<field>`. */
  readonly field?: string;
  /** Its own type, when it carries no Data field. */
  readonly type?: string;
  readonly required?: boolean;
}

/** What of the operation the contract reads. */
export interface ContractOperation {
  readonly id: string;
  readonly call?: string;
  readonly input?: readonly ContractSheetField[];
  readonly output?: readonly ContractSheetField[];
}

/** A field of the contract: its name, its zod type, and where it comes from. */
export interface ContractField {
  readonly name: string;
  /** The Data field it carries (`rendez_vous.creneau_id`), or null for a field of its own. */
  readonly field: string | null;
  /** Its zod type (`z.uuid()`). */
  readonly zod: string;
  readonly required: boolean;
  /** `data`: typed from Data; `own`: from its own type; `missing`: it names a Data field that does not exist. */
  readonly source: "data" | "own" | "missing";
}

export interface Contract {
  /** The route's name in the code (`rdv_create`). */
  readonly name: string;
  readonly method: string | null;
  /** oRPC's path, its parameters in braces (`/rendez-vous/{id}`). */
  readonly path: string | null;
  readonly input: readonly ContractField[];
  readonly output: readonly ContractField[];
  /** The Data fields the sheet names and Data does not hold (`rendez_vous.couleur`), once each, in order. */
  readonly missing: readonly string[];
  /** The route, as TypeScript. */
  readonly code: string;
}

/** The comments of the generated code, in the reader's language. */
export interface ContractWords {
  /** The first line (`généré depuis la fiche`). */
  readonly generated: string;
  /** After a field Data does not hold (`absent des Données`). */
  readonly missing: string;
}

const ENGLISH: ContractWords = { generated: "generated from the sheet", missing: "not in Data" };

const quote = (value: string) => JSON.stringify(value);

/** The zod type of a Data field: a reference is a uuid, whatever its type says. */
export function zodOfDataField(field: ContractDataField): string {
  if (field.reference) return "z.uuid()";
  return zodOfType(field.type, field);
}

/** The zod type of a type's name (`uuid`, `text`, `integer`…), `uuid[]` for a list; `z.unknown()` for an unknown one. */
export function zodOfType(
  type: string,
  more: Pick<ContractDataField, "values" | "max"> = {},
): string {
  const name = type.trim();
  if (name.endsWith("[]")) return `z.array(${zodOfType(name.slice(0, -2))})`;
  switch (name.toLowerCase()) {
    case "uuid":
      return "z.uuid()";
    case "text":
    case "string":
      return typeof more.max === "number" ? `z.string().max(${more.max})` : "z.string()";
    case "integer":
      return "z.number().int()";
    case "decimal":
    case "number":
      return "z.number()";
    case "boolean":
      return "z.boolean()";
    case "timestamp":
      return "z.iso.datetime()";
    case "date":
      return "z.iso.date()";
    case "time":
      return "z.iso.time()";
    case "enum":
      return more.values && more.values.length > 0
        ? `z.enum([${more.values.map(quote).join(", ")}])`
        : "z.string()";
    default:
      return "z.unknown()";
  }
}

/** A field of the sheet as the contract types it, from Data when it carries a Data field. */
function contractField(sheet: ContractSheetField, tables: readonly ContractTable[]): ContractField {
  if (sheet.field) {
    const [tableId, fieldName] = sheet.field.split(".", 2);
    const found = tables
      .find((table) => table.id === tableId)
      ?.fields.find((field) => field.name === fieldName);
    if (!found) {
      return {
        name: sheet.name,
        field: sheet.field,
        zod: sheet.type ? zodOfType(sheet.type) : "z.unknown()",
        required: sheet.required ?? true,
        source: "missing",
      };
    }
    return {
      name: sheet.name,
      field: sheet.field,
      zod: zodOfDataField(found),
      required: sheet.required ?? found.required ?? true,
      source: "data",
    };
  }
  return {
    name: sheet.name,
    field: null,
    zod: zodOfType(sheet.type ?? ""),
    required: sheet.required ?? true,
    source: "own",
  };
}

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** `z.object({ … })`, one field a line, a field Data does not hold commented. */
function objectCode(fields: readonly ContractField[], words: ContractWords, indent: string) {
  if (fields.length === 0) return "z.object({})";
  const lines = fields.map((field) => {
    const key = IDENTIFIER.test(field.name) ? field.name : quote(field.name);
    const type = `${field.zod}${field.required ? "" : ".optional()"}`;
    const comment = field.source === "missing" ? ` // ${field.field} ${words.missing}` : "";
    return `${indent}  ${key}: ${type},${comment}`;
  });
  return `z.object({\n${lines.join("\n")}\n${indent}})`;
}

/** The route's name in the code: the operation's key, `.` and `-` as `_` (`rdv.create` → `rdv_create`). */
export const routeName = (id: string) => id.replace(/[^A-Za-z0-9_$]/g, "_");

/** oRPC's path: `/rendez-vous/:id` → `/rendez-vous/{id}`. */
export const orpcPath = (path: string) => path.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, "{$1}");

/**
 * The contract of an operation: its oRPC route (`oc.route({ method, path })`) with its zod input and output. A field that
 * carries a Data field is typed from Data (`rendez_vous.creneau_id`, a reference, is a `z.uuid()`); a field of its own
 * from its type; a Data field that does not exist is listed in `missing` and typed from its own type, else
 * `z.unknown()`, with a comment. A field is required unless the sheet, else Data, says otherwise.
 */
export function contractOf(
  operation: ContractOperation,
  tables: readonly ContractTable[],
  words: ContractWords = ENGLISH,
): Contract {
  const input = (operation.input ?? []).map((field) => contractField(field, tables));
  const output = (operation.output ?? []).map((field) => contractField(field, tables));
  const missing = [
    ...new Set(
      [...input, ...output].flatMap((field) =>
        field.source === "missing" && field.field ? [field.field] : [],
      ),
    ),
  ];
  const method = methodOf(operation.call);
  const rawPath = pathOf(operation.call);
  const path = rawPath === null ? null : orpcPath(rawPath);
  const name = routeName(operation.id);
  const route =
    method && path ? [`  .route({ method: ${quote(method)}, path: ${quote(path)} })`] : [];
  const code = [
    `// ${words.generated}`,
    `export const ${name} = oc`,
    ...route,
    `  .input(${objectCode(input, words, "  ")})`,
    `  .output(${objectCode(output, words, "  ")});`,
  ].join("\n");
  return { name, method, path, input, output, missing, code };
}
