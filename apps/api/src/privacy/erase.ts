import {
  coreActivity,
  coreAgentConfirmations,
  coreAgentConversations,
  coreEvents,
  coreNotifications,
  createKitDatabase,
  type Database,
  type Executor,
  invitations,
  members,
  projectCreations,
  specChanges,
  specEntities,
  specEvolutions,
  users,
  verifications,
} from "@koklo/db";
import type { AnyModule, PrivacyContext, PrivacyPerson } from "@koklo/kit";
import { MAIL_QUEUE } from "@koklo/mail";
import { eq, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { kitLoggerOf, logger } from "../logger.ts";

/**
 * Who a change was made by once its author is erased (KO-027): git commits still need an author, and this one names
 * nobody. Screens show "Former member" from the catalogs (`kit.actor.formerMember`), never this text.
 */
export const FORMER_MEMBER_AUTHOR = {
  id: "former-member",
  name: "Former member",
  email: "former-member@users.noreply.koklo.invalid",
} as const;

/** What replaces the person's address and name inside stored parameters and payloads. */
const ERASED = "—";

/** The context of a module's privacy handler: one organization, every space, as the platform. */
export function privacyContextOf(
  executor: Executor,
  module: AnyModule,
  organizationId: string,
): PrivacyContext {
  return {
    organizationId,
    db: createKitDatabase(executor, { organizationId, spaceId: null, spaces: "organization" }),
    log: kitLoggerOf(logger.child({ privacy: module.id, organization: organizationId })),
  };
}

/** `%text%` for `ilike`, with the text's own `%`, `_` and `\\` taken literally. */
const containing = (text: string) => `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What erasure looks for in other people's rows: her address anywhere, her name as a whole word. */
export interface ErasedTraces {
  readonly email: string;
  readonly name: string;
}

/**
 * Every string of a JSON value, with the address and the name replaced, whatever their case. The address goes
 * wherever it appears; the name only as whole words ("Léa" in "Merci Léa !", never in "Léandre"), so a short name
 * does not eat other words.
 */
export function scrubbed(value: unknown, traces: ErasedTraces): unknown {
  const name = traces.name.normalize("NFC").trim().replace(/\s+/g, " ");
  const patterns = [new RegExp(escaped(traces.email), "giu")];
  if (name !== "") {
    const words = name.split(" ").map(escaped).join("\\s+");
    patterns.push(new RegExp(`(?<![\\p{L}\\p{N}\\p{M}])${words}(?![\\p{L}\\p{N}\\p{M}])`, "giu"));
  }
  const walk = (node: unknown): unknown => {
    if (typeof node === "string") {
      const out = patterns.reduce(
        (text, pattern) => text.replace(pattern, ERASED),
        node.normalize("NFC"),
      );
      return out === node.normalize("NFC") ? node : out;
    }
    if (Array.isArray(node)) return node.map(walk);
    if (node !== null && typeof node === "object") {
      return Object.fromEntries(Object.entries(node).map(([key, item]) => [key, walk(item)]));
    }
    return node;
  };
  return walk(value);
}

/**
 * Removes the address and the name from JSON columns of other people's rows (a log entry's parameters, an event's
 * payload, an agent's pending input): the rows stay, the address and the name go.
 */
async function scrubJson(
  tx: Executor,
  table: PgTable & { id: PgColumn },
  columns: readonly PgColumn[],
  traces: ErasedTraces,
): Promise<void> {
  const needles = [traces.email, traces.name.trim()].filter((needle) => needle !== "");
  const matches: SQL[] = columns.flatMap((column) =>
    needles.map((needle) => sql`${column}::text ilike ${containing(needle)}`),
  );
  const rows = (await tx
    .select()
    .from(table)
    .where(or(...matches))) as Record<string, unknown>[];
  for (const row of rows) {
    const changes = Object.fromEntries(
      Object.entries(table)
        .filter(([, column]) => columns.includes(column as PgColumn))
        .map(([key]) => [key, scrubbed(row[key], traces)]),
    );
    await tx
      .update(table)
      .set(changes)
      .where(eq(table.id, row.id as string));
  }
}

/**
 * Deletes the emails to or about her that wait in the queue (KO-108): the jobs of `core.mail` that are not finished
 * (created, retrying or running) and whose data holds her address or her name, or is addressed to her account. A
 * finished job is deleted by pg-boss within the hour (`deleteAfterSeconds`); a running one that already left the
 * building cannot be recalled. Nothing to do where pg-boss never ran (its schema is not there).
 */
async function deleteQueuedMail(tx: Executor, person: PrivacyPerson): Promise<void> {
  const present = await tx.execute(sql`select to_regclass('pgboss.job') as name`);
  if (!(present.rows[0] as { name: string | null } | undefined)?.name) return;
  const needles = [person.email, person.name.trim()].filter((needle) => needle !== "");
  const matches = needles.map((needle) => sql`data::text ilike ${containing(needle)}`);
  await tx.execute(sql`
    delete from pgboss.job
    where name = ${MAIL_QUEUE}
      and state in ('created', 'retry', 'active')
      and (data->'to'->>'userId' = ${person.userId} or ${sql.join(matches, sql` or `)})
  `);
}

/**
 * Erases a person (KO-027), irreversibly, in one transaction:
 * 1. each module's `privacy.erasePerson`, in every organization she belongs to;
 * 2. her authorship of spec changes and items, replaced by a former member's;
 * 3. her address and her name in stored parameters, payloads and pending inputs, the client noted when a project
 *    was created, her invitations and her email codes;
 * 4. her emails still waiting in the queue (`core.mail` jobs not yet sent: they hold her address and name);
 * 5. her conversations with Koklo and their messages (what she said and what Koklo answered her);
 * 6. her `users` row, which takes with it her sessions, accounts, memberships, grants, tokens, notifications and
 *    requests, and leaves her log entries without her (`user_id` set to null: "Former member").
 * Erasing someone already erased does nothing.
 */
export async function erasePerson(
  db: Database,
  modules: readonly AnyModule[],
  userId: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(eq(users.id, userId));
    if (!found) return false;
    const person: PrivacyPerson = {
      userId: found.id,
      email: found.email.toLowerCase(),
      name: found.name,
    };
    const organizations = await tx
      .select({ id: members.organizationId })
      .from(members)
      .where(eq(members.userId, userId));
    for (const module of modules) {
      if (!module.privacy) continue;
      for (const { id } of organizations) {
        await module.privacy.erasePerson({ person, ctx: privacyContextOf(tx, module, id) });
      }
    }
    await tx
      .update(specChanges)
      .set({
        authorId: FORMER_MEMBER_AUTHOR.id,
        authorName: FORMER_MEMBER_AUTHOR.name,
        authorEmail: FORMER_MEMBER_AUTHOR.email,
      })
      .where(
        or(
          eq(specChanges.authorId, userId),
          sql`lower(${specChanges.authorEmail}) = ${person.email}`,
        ),
      );
    await tx
      .update(specEntities)
      .set({ updatedBy: null })
      .where(eq(specEntities.updatedBy, userId));
    await tx
      .update(specEvolutions)
      .set({ updatedBy: null })
      .where(eq(specEvolutions.updatedBy, userId));
    await scrubJson(tx, coreActivity, [coreActivity.messageParams], person);
    await scrubJson(tx, coreEvents, [coreEvents.payload], person);
    await scrubJson(
      tx,
      coreNotifications,
      [coreNotifications.messageParams, coreNotifications.detailParams],
      person,
    );
    await scrubJson(tx, coreAgentConfirmations, [coreAgentConfirmations.input], person);
    // A client noted when a project was created (KO-106) is a person's name and address held without her account.
    await tx
      .update(projectCreations)
      .set({ clientName: null, clientEmail: null, clientCompany: null })
      .where(sql`lower(${projectCreations.clientEmail}) = ${person.email}`);
    await tx.delete(invitations).where(sql`lower(${invitations.email}) = ${person.email}`);
    await tx
      .delete(verifications)
      .where(
        or(
          sql`lower(${verifications.identifier}) = ${person.email}`,
          sql`${verifications.value} ilike ${containing(person.email)}`,
        ),
      );
    await deleteQueuedMail(tx, person);
    // Her conversations with Koklo and what they hold (KO-206, KO-308) go with her: named here, not left to the cascade.
    await tx.delete(coreAgentConversations).where(eq(coreAgentConversations.userId, userId));
    await tx.delete(users).where(eq(users.id, userId));
    return true;
  });
}
