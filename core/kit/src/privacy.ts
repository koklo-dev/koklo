/**
 * What a module holds about a person, and how it hands it over or forgets it (GDPR, KO-027). Every module whose tables
 * hold person data declares `privacy` in `defineModule`; startup (`validateModules`) refuses one that does not.
 *
 * A column holds person data when it is marked (`person()`, `.person()`), or when its SQL name says so: `user_id`,
 * `email`, or a name ending in `_user_id` or `_email` (`owner_user_id`, `contact_email`). The rule is deterministic,
 * so a forgotten mark on `userId: text()` is still caught.
 */
import type { KitDatabase, KitLogger } from "./context.ts";
import { KitManifestError } from "./errors.ts";
import type { AnyTable, ChangesOf, WhereOf } from "./table.ts";

export { isPersonColumnName, PERSON_COLUMN_NAME } from "./table.ts";

/**
 * Where a privacy handler runs: one organization at a time, as the platform (every space of it), in the transaction
 * of the whole export or erasure.
 */
export interface PrivacyContext {
  readonly organizationId: string;
  /** The module tables, scoped to the organization and every one of its spaces. */
  readonly db: KitDatabase;
  readonly log: KitLogger;
}

/** The person an export or an erasure is about. */
export interface PrivacyPerson {
  /** `users.id`: the value of `person()` columns. */
  readonly userId: string;
  /** Her address, for columns that hold an email. */
  readonly email: string;
  /** Her name as she gave it, for text that quotes it (a parameter, a free comment). */
  readonly name: string;
}

export interface PersonPrivacyArgs {
  readonly person: PrivacyPerson;
  readonly ctx: PrivacyContext;
}

export interface OrganizationPrivacyArgs {
  readonly ctx: PrivacyContext;
}

/**
 * Files of an archive, by name without extension (`sprints`): each value becomes `<module>/<name>.json`. Values must
 * be JSON-serialisable (rows as read are).
 */
export type PrivacyFiles = Readonly<Record<string, unknown>>;

export interface PrivacyHandlers {
  /** What the module holds about the person in this organization: rows she wrote, rows that name her. */
  exportPerson(args: PersonPrivacyArgs): Promise<PrivacyFiles>;
  /**
   * Forgets the person in this organization: her own data goes, her authorship is removed (person columns set to
   * null, shown as "Former member"), content that belongs to the project stays. Irreversible; must be idempotent.
   */
  erasePerson(args: PersonPrivacyArgs): Promise<void>;
  /** Everything the module holds for this organization, for its Owner. */
  exportOrganization(args: OrganizationPrivacyArgs): Promise<PrivacyFiles>;
}

/** Declares a module's privacy handlers (`privacy: definePrivacy({ ... })`). */
export function definePrivacy(handlers: PrivacyHandlers): PrivacyHandlers {
  return Object.freeze({ ...handlers });
}

/** `owner_id` → `ownerId`, the key a column has in rows. */
function keyOf(table: AnyTable, name: string): string {
  return table.allColumns.find((col) => col.name === name)?.key ?? name;
}

function personValue(name: string, person: PrivacyPerson): string {
  return name === "email" || name.endsWith("_email") ? person.email : person.userId;
}

/**
 * The privacy of modules whose person columns only point to authors (who created, who is assigned): export the rows
 * that name the person, erase by setting those columns to null, export every row for the organization. A person
 * column must then be optional; write your own handlers when a row is the person's own data and must go with her.
 */
export function tablePrivacy(tables: readonly AnyTable[]): PrivacyHandlers {
  const required = tables.flatMap((table) =>
    table.allColumns
      .filter((col) => table.personColumns.includes(col.name) && !col.spec.nullable)
      .map(
        (col) =>
          `Table ${table.name}: person column ${col.name} must be optional() for tablePrivacy, or write your own erasePerson.`,
      ),
  );
  if (required.length > 0) throw new KitManifestError(required);
  const named = (table: AnyTable, person: PrivacyPerson) =>
    table.personColumns.map((name) => ({
      key: keyOf(table, name),
      value: personValue(name, person),
    }));
  return definePrivacy({
    async exportPerson({ person, ctx }) {
      const files: Record<string, unknown> = {};
      for (const table of tables) {
        const seen = new Map<string, unknown>();
        for (const { key, value } of named(table, person)) {
          for (const row of await ctx.db.select(table, {
            where: { [key]: value } as unknown as WhereOf<AnyTable>,
          })) {
            seen.set(row.id, row);
          }
        }
        if (seen.size > 0) files[table.name] = [...seen.values()];
      }
      return files;
    },
    async erasePerson({ person, ctx }) {
      for (const table of tables) {
        for (const { key, value } of named(table, person)) {
          await ctx.db.update(
            table,
            { [key]: value } as unknown as WhereOf<AnyTable>,
            { [key]: null } as unknown as ChangesOf<AnyTable>,
          );
        }
      }
    },
    async exportOrganization({ ctx }) {
      const files: Record<string, unknown> = {};
      for (const table of tables) files[table.name] = await ctx.db.select(table);
      return files;
    },
  });
}

/** For a module that holds nothing about anyone: an empty export, nothing to erase. */
export const holdsNoPersonData: PrivacyHandlers = definePrivacy({
  exportPerson: async () => ({}),
  erasePerson: async () => undefined,
  exportOrganization: async () => ({}),
});

/** Startup issues: a module whose tables hold person data must say what it does with it. */
export function privacyIssues(module: {
  readonly id: string;
  readonly tables?: readonly { readonly name: string; readonly personColumns: readonly string[] }[];
  readonly privacy?: unknown;
}): string[] {
  if (module.privacy !== undefined) return [];
  return (module.tables ?? [])
    .filter((table) => table.personColumns.length > 0)
    .map(
      (table) =>
        `Module ${module.id} has no privacy handler, but its table ${table.name} holds person data (${table.personColumns.join(", ")}): add privacy: { exportPerson, erasePerson, exportOrganization } to defineModule (KO-027).`,
    );
}
