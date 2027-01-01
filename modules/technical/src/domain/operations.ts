import { z } from "@koklo/kit";

/**
 * An operation of the API, as a person writes it (KO-1309). The file itself is `core/spec-format`'s
 * `technical.operation` (`api/endpoints/<zone>.<verb>.yaml`), which the codec checks whole; a module imports only the
 * Kit, so the shape is written again here, and the API's tests check it stays the format's.
 */

/** An operation's key, `<zone>.<verb>` (`rdv.create`, `cre.list`), as `core/spec-format`'s `OPERATION_NAME`. */
export const OPERATION_ID = /^[a-z0-9][A-Za-z0-9_-]*\.[a-z0-9][A-Za-z0-9_-]*$/;
/** The name of an input or output field (`creneau_id`, `items[]`). */
export const OPERATION_FIELD_NAME = /^[A-Za-z][A-Za-z0-9_.[\]]{0,80}$/;
/** A Data field, `<table>.<field>` (`rendez_vous.creneau_id`). */
export const DATA_FIELD_REF = /^[a-z0-9][a-z0-9_-]{0,62}\.[a-z_][a-z0-9_]{0,62}$/;
/** The HTTP methods a call names. */
export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
/** The call: a method then a path, `GET /creneaux`, `POST /rendez-vous/:id/annuler`. */
export const OPERATION_CALL = new RegExp(`^(${HTTP_METHODS.join("|")}) (/[^\\s]*)$`);
/** Whether it reads the data, writes it, or only runs inside the site. */
export const OPERATION_ACCESS = ["read", "write", "internal"] as const;
export type OperationAccess = (typeof OPERATION_ACCESS)[number];

const oneLine = (max: number) =>
  z
    .string()
    .max(max)
    .transform((value) => value.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim());
const label = (max: number) => oneLine(max).pipe(z.string().min(1));
/** An optional line: an empty one is left out, so the file holds only what was written. */
const optionalLine = (max: number) =>
  oneLine(max)
    .optional()
    .transform((value) => (value ? value : undefined));

const compact = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;

/** An input or output field: its name, and the Data field it carries (`creneaux.debut`) or its own type. */
export const OperationFieldInput = z
  .object({
    name: z.string().trim().regex(OPERATION_FIELD_NAME),
    field: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value ? value : undefined))
      .pipe(z.string().regex(DATA_FIELD_REF).optional()),
    type: optionalLine(80),
    required: z.boolean().optional(),
    note: optionalLine(300),
  })
  .transform(compact);
export type OperationField = z.output<typeof OperationFieldInput>;

/**
 * An operation: what it does (`Réserver un créneau`), its call (`POST /rendez-vous`), who calls it (`Cliente`), whether
 * it reads or writes (from the call's method when left out: `GET` reads, the others write), its input and output fields,
 * and the features of the Functional spec that call it.
 */
export const OperationInput = z
  .object({
    title: label(200),
    call: optionalLine(200).pipe(z.string().regex(OPERATION_CALL).optional()),
    who: label(120),
    access: z.enum(OPERATION_ACCESS).optional(),
    component: optionalLine(80),
    input: z.array(OperationFieldInput).max(100).default([]),
    output: z.array(OperationFieldInput).max(100).default([]),
    errors: z
      .array(z.object({ code: label(80), when: label(300) }))
      .max(50)
      .default([]),
    features: z
      .array(
        z
          .string()
          .trim()
          .regex(/^F-\d{3,}$/),
      )
      .max(100)
      .default([]),
    rules: z
      .array(
        z
          .string()
          .trim()
          .regex(/^R-\d{3,}$/),
      )
      .max(100)
      .default([]),
    limit: optionalLine(200),
  })
  .transform((value) =>
    compact({
      ...value,
      access: value.access ?? (methodOf(value.call) === "GET" ? "read" : "write"),
    }),
  );
export type OperationData = z.output<typeof OperationInput>;

/** The method of a call (`POST`), or null without one. */
export function methodOf(call: unknown): string | null {
  const found = typeof call === "string" ? OPERATION_CALL.exec(call) : null;
  return found?.[1] ?? null;
}

/** The path of a call (`/rendez-vous/:id`), or null without one. */
export function pathOf(call: unknown): string | null {
  const found = typeof call === "string" ? OPERATION_CALL.exec(call) : null;
  return found?.[2] ?? null;
}

const VERBS: Readonly<Record<string, string>> = {
  GET: "get",
  POST: "create",
  PUT: "set",
  PATCH: "update",
  DELETE: "delete",
};

const slug = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/**
 * An operation's key: the `<zone>.<verb>` given, else its zone (its group, or the call's first word) and the verb of its
 * call's method (`POST /rendez-vous` in `rendez-vous` → `rendez-vous.create`), made unique with a number.
 */
export function operationKey(
  data: Readonly<Record<string, unknown>>,
  used: readonly string[],
): string {
  const given = typeof data.id === "string" ? data.id.trim() : "";
  if (OPERATION_ID.test(given)) return given;
  const path = pathOf(data.call);
  const zone = slug(data.group) || slug(path?.split("/")[1]) || "api";
  const verb = VERBS[methodOf(data.call) ?? ""] ?? "run";
  const base = `${zone}.${verb}`;
  let key = base;
  for (let rank = 2; used.includes(key); rank += 1) key = `${base}${rank}`;
  return key;
}
