/**
 * Business tables of a module (ADR 0004, KO-008). A module declares its tables with `defineTable` and the Kit's own
 * column builders: no query builder or driver here. `@koklo/db` turns these declarations into Drizzle tables,
 * generates and applies the module's migrations, and gives operations a scoped `ctx.db`.
 *
 * Every table gets `id`, `organization_id`, `space_id` (left out for organization-wide data, declared with
 * `{ scope: "organization" }`), `created_at` and `updated_at`.
 */
import { z } from "zod";
import { KitManifestError } from "./errors.ts";

export const COLUMN_TYPES = [
  "text",
  "integer",
  "bigint",
  "boolean",
  "timestamp",
  "date",
  "uuid",
  "json",
] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

export const TABLE_SCOPES = ["space", "organization"] as const;
/** `space`: rows belong to one space (the default). `organization`: data shared by the whole organization. */
export type TableScope = (typeof TABLE_SCOPES)[number];

export type ColumnDefault =
  | { readonly kind: "value"; readonly value: string | number | boolean | null }
  | { readonly kind: "now" }
  | { readonly kind: "random" };

export type OnDelete = "cascade" | "set null" | "restrict";

/** What the platform needs to know about a column, without its TypeScript type. */
export interface ColumnSpec {
  readonly type: ColumnType;
  readonly nullable: boolean;
  readonly default?: ColumnDefault;
  readonly unique: boolean;
  /** Holds data about a person (a user id, an email, a name): GDPR export and erasure must handle it (KO-027). */
  readonly person: boolean;
  /** Points to the `id` of another module table; a thunk, so two tables can point to each other. */
  readonly references?: { readonly table: () => TableRef; readonly onDelete: OnDelete };
}

/**
 * A column. `T` is its value, `Nullable` whether it accepts `null`, `Defaulted` whether the database fills it when an
 * insert leaves it out. Columns are required (`not null`) unless marked `optional()`.
 */
export interface Column<T, Nullable extends boolean = false, Defaulted extends boolean = false> {
  readonly kind: "column";
  readonly spec: ColumnSpec;
  /** Type-level only. */
  readonly __type?: {
    readonly value: T;
    readonly nullable: Nullable;
    readonly defaulted: Defaulted;
  };
  /** Accepts `null`, and may be left out of an insert. */
  optional(): Column<T, true, Defaulted>;
  default(value: T & (string | number | boolean)): Column<T, Nullable, true>;
  unique(): Column<T, Nullable, Defaulted>;
  /** Marks a column that holds data about a person (KO-027). */
  person(): Column<T, Nullable, Defaulted>;
  references(
    table: () => TableRef,
    options?: { readonly onDelete?: OnDelete },
  ): Column<T, Nullable, Defaulted>;
  /** `timestamp` columns only: the time of the insert. */
  defaultNow(this: Column<Date, Nullable, Defaulted>): Column<Date, Nullable, true>;
  /** `uuid` columns only: a random uuid. */
  defaultRandom(this: Column<string, Nullable, Defaulted>): Column<string, Nullable, true>;
}

// biome-ignore lint/suspicious/noExplicitAny: a column of any value, for constraints.
export type AnyColumn = Column<any, boolean, boolean>;
export type Columns = Readonly<Record<string, AnyColumn>>;

function column<T>(spec: ColumnSpec): Column<T, false, false> {
  const next = <N extends boolean, D extends boolean>(change: Partial<ColumnSpec>) =>
    column<T>({ ...spec, ...change }) as unknown as Column<T, N, D>;
  return Object.freeze({
    kind: "column" as const,
    spec,
    optional: () => next({ nullable: true }),
    default: (value: T & (string | number | boolean)) =>
      next({ default: { kind: "value", value } }),
    unique: () => next({ unique: true }),
    person: () => next({ person: true }),
    references: (table: () => TableRef, options?: { readonly onDelete?: OnDelete }) =>
      next({ references: { table, onDelete: options?.onDelete ?? "cascade" } }),
    defaultNow() {
      if (spec.type !== "timestamp")
        throw new KitManifestError(["defaultNow() is for timestamp columns."]);
      return next({ default: { kind: "now" } });
    },
    defaultRandom() {
      if (spec.type !== "uuid")
        throw new KitManifestError(["defaultRandom() is for uuid columns."]);
      return next({ default: { kind: "random" } });
    },
  }) as unknown as Column<T, false, false>;
}

const base = (type: ColumnType): ColumnSpec => ({
  type,
  nullable: false,
  unique: false,
  person: false,
});

export const text = () => column<string>(base("text"));
export const integer = () => column<number>(base("integer"));
/** A whole number up to 2^53 (`bigint` in the database, a number in rows): amounts in minor units, sizes in bytes. */
export const bigint = () => column<number>(base("bigint"));
export const boolean = () => column<boolean>(base("boolean"));
/** An instant, stored with its time zone. */
export const timestamp = () => column<Date>(base("timestamp"));
/**
 * A calendar date (`2026-02-17`), without time or time zone (ADR 0007): a deadline, a sprint day. Keep the time zone it
 * belongs to next to it (a `text()` column, or the organization's default) and convert with `@koklo/kit/time`; never a
 * midnight timestamp. `ctx.format.calendarDate()` shows the same day to every reader.
 */
export const date = () => column<string>(base("date"));
export const uuid = () => column<string>(base("uuid"));
/** A JSON value (`jsonb`); give its type: `json<{ step: number }>()`. */
export const json = <T = unknown>() => column<T>(base("json"));
/**
 * An amount of money (ADR 0007): never a float, always two columns, the integer amount in the currency's minor units
 * (`bigint`) and its ISO 4217 code. Spread it into the columns: `{ title: text(), ...money("total") }` gives `totalAmount`
 * (12345 for 123,45 €) and `totalCurrency` (`EUR`); `ctx.format.money({ amount, currency })` writes it.
 */
export function money<const Name extends string>(
  name: Name,
): { readonly [K in `${Name}Amount`]: Column<number> } & {
  readonly [K in `${Name}Currency`]: Column<string>;
} {
  return { [`${name}Amount`]: bigint(), [`${name}Currency`]: text() } as {
    readonly [K in `${Name}Amount`]: Column<number>;
  } & { readonly [K in `${Name}Currency`]: Column<string> };
}

let currencies: ReadonlySet<string> | undefined;

/** An amount as operations take it: whole minor units and an ISO 4217 code the runtime knows. */
export const moneySchema = z.object({
  amount: z.number().int(),
  currency: z.string().refine(
    (code) => {
      currencies ??= new Set(Intl.supportedValuesOf("currency"));
      return currencies.has(code);
    },
    { message: "Unknown ISO 4217 currency code" },
  ),
});

/**
 * SQL column names that hold person data even without the `person()` mark (KO-027): `user_id`, `email`, and names
 * ending in `_user_id` or `_email`.
 */
export const PERSON_COLUMN_NAME = /^(?:[a-z0-9_]+_)?(?:user_id|email)$/;

/** True when a column of this SQL name holds person data, mark or not. */
export function isPersonColumnName(name: string): boolean {
  return PERSON_COLUMN_NAME.test(name);
}

/** The id of a person (`users.id`), marked as a person column (KO-027). */
export const person = () => column<string>({ ...base("text"), person: true });

/** The columns `defineTable` adds, by key, in this order. `spaceId` only for space data. */
export const TABLE_SYSTEM_COLUMNS = [
  "id",
  "organizationId",
  "spaceId",
  "createdAt",
  "updatedAt",
] as const;
type SystemKey = (typeof TABLE_SYSTEM_COLUMNS)[number];

/** A column as the platform materialises it: its key in rows, its SQL name, and whether the Kit added it. */
export interface TableColumn {
  readonly key: string;
  /** snake_case name in the database. */
  readonly name: string;
  readonly spec: ColumnSpec;
  readonly system: boolean;
}

export interface TableIndex {
  /** Column keys. */
  readonly columns: readonly string[];
  readonly unique: boolean;
}

/** A column that holds only some values (`CHECK (column IN (...))`). */
export interface TableCheck {
  /** Column key. */
  readonly column: string;
  readonly oneOf: readonly string[];
}

/** The shape every table satisfies; enough for a manifest to list its tables. */
export interface TableRef {
  /** `module_name`, snake_case, plural, e.g. `tickets_sprints`. */
  readonly name: string;
}

export interface KitTable<
  Name extends string = string,
  C extends Columns = Columns,
  S extends TableScope = TableScope,
> extends TableRef {
  readonly kind: "table";
  readonly name: Name;
  readonly scope: S;
  /** The columns the module declared. */
  readonly columns: C;
  /** Every column, the Kit's included, in table order. */
  readonly allColumns: readonly TableColumn[];
  /**
   * SQL names of the columns that hold person data: marked with `person()`, or named `user_id`, `email`, `*_user_id`,
   * `*_email` (KO-027 refuses them without a privacy handler).
   */
  readonly personColumns: readonly string[];
  readonly indexes: readonly TableIndex[];
  /** Columns the database itself restricts to a list of values. */
  readonly checks: readonly TableCheck[];
}

// biome-ignore lint/suspicious/noExplicitAny: any table, for constraints.
export type AnyTable = KitTable<string, any, TableScope>;

type TypeOf<C> = C extends { readonly __type?: infer Info } ? NonNullable<Info> : never;
type ValueOf<C> =
  TypeOf<C> extends { readonly value: infer T; readonly nullable: infer N }
    ? N extends true
      ? T | null
      : T
    : never;
type Simplify<T> = { [K in keyof T]: T[K] } & {};
type ColumnsOf<T> = T extends KitTable<string, infer C, TableScope> ? C : never;
type ScopeOf<T> = T extends KitTable<string, Columns, infer S> ? S : never;
type SpaceKey<T> = ScopeOf<T> extends "space" ? { spaceId: string } : unknown;

/** A row as read: the Kit's columns, then the module's. */
export type RowOf<T extends AnyTable> = Simplify<
  { id: string; organizationId: string; createdAt: Date; updatedAt: Date } & SpaceKey<T> & {
      -readonly [K in keyof ColumnsOf<T>]: ValueOf<ColumnsOf<T>[K]>;
    }
>;

type RequiredKeys<C> = {
  [K in keyof C]: TypeOf<C[K]> extends { readonly nullable: false; readonly defaulted: false }
    ? K
    : never;
}[keyof C];

/**
 * A row to insert. `id`, the timestamps and the scoping columns are filled by the platform: `ctx.db` sets the
 * organization and, unless given, the current space.
 */
export type NewRowOf<T extends AnyTable> = Simplify<
  { -readonly [K in RequiredKeys<ColumnsOf<T>>]: ValueOf<ColumnsOf<T>[K]> } & {
    -readonly [K in Exclude<keyof ColumnsOf<T>, RequiredKeys<ColumnsOf<T>>>]?: ValueOf<
      ColumnsOf<T>[K]
    >;
  } & { id?: string; organizationId?: string } & Partial<SpaceKey<T>>
>;

/** The columns an update may change. */
export type ChangesOf<T extends AnyTable> = Simplify<
  { -readonly [K in keyof ColumnsOf<T>]?: ValueOf<ColumnsOf<T>[K]> } & Partial<SpaceKey<T>>
>;

/** Equality filters joined with `and`; an array means "one of", `null` means "is null". */
export type WhereOf<T extends AnyTable> = {
  [K in keyof RowOf<T>]?: RowOf<T>[K] | readonly NonNullable<RowOf<T>[K]>[];
};

export interface SelectQuery<T extends AnyTable> {
  readonly where?: WhereOf<T>;
  readonly orderBy?:
    | (keyof RowOf<T> & string)
    | readonly { readonly column: keyof RowOf<T> & string; readonly direction?: "asc" | "desc" }[];
  readonly limit?: number;
  readonly offset?: number;
}

export interface TableOptions<C extends Columns, S extends TableScope> {
  /** `organization` for data shared by the whole organization (no `space_id`). Defaults to `space`. */
  readonly scope?: S;
  readonly indexes?: readonly {
    readonly columns: readonly (keyof C | SystemKey)[];
    readonly unique?: boolean;
  }[];
  /** Text columns the database restricts to a list of values (`CHECK`), e.g. a status. */
  readonly checks?: readonly { readonly column: keyof C; readonly oneOf: readonly string[] }[];
}

const SNAKE_CASE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const CAMEL_CASE = /^[a-z][a-zA-Z0-9]*$/;
/** PostgreSQL truncates identifiers longer than this. */
const MAX_IDENTIFIER = 63;

export const snakeCase = (key: string) =>
  key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

function systemColumns(scope: TableScope): TableColumn[] {
  const now: ColumnSpec = { ...base("timestamp"), default: { kind: "now" } };
  const columns: TableColumn[] = [
    { key: "id", name: "id", spec: { ...base("uuid"), default: { kind: "random" } }, system: true },
    { key: "organizationId", name: "organization_id", spec: base("text"), system: true },
  ];
  if (scope === "space")
    columns.push({ key: "spaceId", name: "space_id", spec: base("uuid"), system: true });
  columns.push(
    { key: "createdAt", name: "created_at", spec: now, system: true },
    { key: "updatedAt", name: "updated_at", spec: now, system: true },
  );
  return columns;
}

function columnIssues(name: string, key: string, value: unknown): string[] {
  const issues: string[] = [];
  if ((TABLE_SYSTEM_COLUMNS as readonly string[]).includes(key)) {
    issues.push(`Table ${name}: column ${key} is added by defineTable; remove it.`);
  } else if (!CAMEL_CASE.test(key)) {
    issues.push(`Table ${name}: column ${key} must be camelCase, e.g. startsOn.`);
  }
  if ((value as { kind?: unknown } | null)?.kind !== "column") {
    issues.push(
      `Table ${name}: column ${key} must be made with a column helper (text(), integer()…).`,
    );
  }
  return issues;
}

function tableIssues(
  name: string,
  columns: Columns,
  options: TableOptions<Columns, TableScope>,
): string[] {
  const scope = options.scope ?? "space";
  const known = new Set([...Object.keys(columns), ...systemColumns(scope).map((col) => col.key)]);
  return [
    ...(SNAKE_CASE.test(name) ? [] : [`Table ${name} must be snake_case, e.g. tickets_sprints.`]),
    ...(name.length > MAX_IDENTIFIER
      ? [`Table ${name} must be at most ${MAX_IDENTIFIER} characters.`]
      : []),
    ...(TABLE_SCOPES.includes(scope)
      ? []
      : [`Table ${name}: scope must be space or organization.`]),
    ...Object.entries(columns).flatMap(([key, value]) => columnIssues(name, key, value)),
    ...(options.indexes ?? []).flatMap((index) =>
      index.columns
        .map(String)
        .filter((key) => !known.has(key))
        .map((key) => `Table ${name}: index column ${key} does not exist.`),
    ),
    ...(options.checks ?? [])
      .filter((check) => !known.has(String(check.column)))
      .map((check) => `Table ${name}: check column ${String(check.column)} does not exist.`),
  ];
}

/**
 * Declares a business table. The name starts with the module id (`tickets_sprints` in module `tickets`); startup
 * (`validateModules`) refuses a table whose name does not, and this function refuses a malformed table right away.
 */
export function defineTable<
  const Name extends string,
  const C extends Columns,
  const S extends TableScope = "space",
>(name: Name, columns: C, options: TableOptions<C, S> = {}): KitTable<Name, C, S> {
  const issues = tableIssues(
    name,
    columns,
    options as unknown as TableOptions<Columns, TableScope>,
  );
  if (issues.length > 0) throw new KitManifestError(issues);
  const scope = (options.scope ?? "space") as S;
  const own = Object.entries(columns).map(
    ([key, value]): TableColumn => ({ key, name: snakeCase(key), spec: value.spec, system: false }),
  );
  const [id, organizationId, ...rest] = systemColumns(scope);
  const timestamps = rest.slice(-2);
  const spaceId = rest.slice(0, -2);
  const allColumns = [id, organizationId, ...spaceId, ...own, ...timestamps] as TableColumn[];
  const indexes: TableIndex[] = [
    {
      columns: scope === "space" ? ["organizationId", "spaceId"] : ["organizationId"],
      unique: false,
    },
    ...(options.indexes ?? []).map((index) => ({
      columns: index.columns.map(String),
      unique: index.unique ?? false,
    })),
  ];
  return Object.freeze({
    kind: "table" as const,
    name,
    scope,
    columns,
    allColumns: Object.freeze(allColumns),
    personColumns: Object.freeze(
      own.filter((col) => col.spec.person || isPersonColumnName(col.name)).map((col) => col.name),
    ),
    indexes: Object.freeze(indexes),
    checks: Object.freeze(
      (options.checks ?? []).map((check) => ({
        column: String(check.column),
        oneOf: Object.freeze([...check.oneOf]),
      })),
    ),
  });
}
