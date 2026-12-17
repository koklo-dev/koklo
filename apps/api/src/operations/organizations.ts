import { randomUUID } from "node:crypto";
import { coreOperationSpecs, ROLES, type Role } from "@koklo/contract";
import { coreRoleGrants, type Executor, members, organizations, sessions, users } from "@koklo/db";
import {
  type Actor,
  type AnyOperation,
  Conflict,
  cityOfTimeZone,
  defineOperation,
  Forbidden,
  interfaceLanguage,
  isReservedSlug,
  isValidSlug,
  productSpace,
  SLUG_MAX,
  slugFromName,
} from "@koklo/kit";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { kitMessage } from "../messages.ts";
import { createSpace } from "../spaces.ts";
import { executorOf, sessionIdOf, spacesOf } from "./context.ts";

/**
 * The person an organization is created for, never the system. Her agent (a local one over MCP, the Koklo agent) acts
 * for her within her permissions, so it passes: the key says "a person is needed", not "only the person".
 */
function personIdOf(actor: Actor): string {
  if (actor.kind === "system") throw new Forbidden({ key: "kit.error.noPerson" });
  return actor.userId;
}

/** Whether nobody holds this address: it is neither in use nor one of the application's own routes. */
async function isFree(db: Executor, slug: string): Promise<boolean> {
  if (isReservedSlug(slug)) return false;
  const [row] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.slug, slug));
  return row === undefined;
}

/** How many numbered suggestions are tried before giving up (the address stays "taken", with no suggestion). */
const SUGGESTION_ATTEMPTS = 50;

/** `base` and a suffix, the base cut so that the whole stays within the address' length. */
const withSuffix = (base: string, suffix: string) =>
  `${base.slice(0, SLUG_MAX - suffix.length - 1).replace(/-+$/, "")}-${suffix}`;

/**
 * A free address close to a taken one: first with the place of the caller's time zone (`atelier-lumiere-paris`), then
 * numbered (`atelier-lumiere-2`).
 */
async function suggestionFor(db: Executor, slug: string, timeZone: string): Promise<string | null> {
  const city = cityOfTimeZone(timeZone);
  const candidates = [
    ...(city && city !== "utc" ? [withSuffix(slug, city)] : []),
    ...Array.from({ length: SUGGESTION_ATTEMPTS }, (_, index) =>
      withSuffix(slug, String(index + 2)),
    ),
  ];
  for (const candidate of candidates) {
    if (isValidSlug(candidate) && (await isFree(db, candidate))) return candidate;
  }
  return null;
}

/**
 * Whether an address is free (KO-103): the screen asks while the person types, an agent before it creates. A taken or
 * reserved address comes with a free one close to it. Reads nothing but the address.
 */
const checkSlug = defineOperation({
  ...coreOperationSpecs.teamCheckSlug,
  async run({ input, ctx }) {
    const db = executorOf(ctx);
    const { slug } = input;
    if (!isValidSlug(slug)) {
      // What a name makes of itself is offered when it is a usable address.
      const made = slugFromName(slug);
      const suggestion = isValidSlug(made) && (await isFree(db, made)) ? made : null;
      return { slug, status: "invalid" as const, suggestion };
    }
    if (await isFree(db, slug)) return { slug, status: "free" as const, suggestion: null };
    return {
      slug,
      status: "taken" as const,
      suggestion: await suggestionFor(db, slug, ctx.timeZone),
    };
  },
});

/** A unique constraint refused the row: another organization took the address between the check and the insert. */
const isUniqueViolation = (error: unknown): boolean => {
  const { code, cause } = error as { code?: string; cause?: { code?: string } };
  return code === "23505" || cause?.code === "23505";
};

/**
 * Creates the organization of a person who has none (KO-103). The invoker allocates its id and refuses a person who
 * already belongs to one; in the call's transaction the organization is written with its defaults (the language of
 * its projects, the Owner's time zone), the person becomes its Owner (member and organization grant), and its Product
 * space is created with her as lead, with the modules the template enables. It becomes the active organization of the
 * calling session, so the screen goes on to the next step. Nothing mentions the space: it is the home of the first
 * projects (KO-106).
 */
const createOrganization = defineOperation({
  ...coreOperationSpecs.teamCreateOrganization,
  async run({ input, ctx }) {
    const db = executorOf(ctx);
    const personId = personIdOf(ctx.actor);
    const organizationId = ctx.organizationId;
    // The invoker checked the membership before the transaction began: calls of the same person made together all
    // passed it. One lock per person, held until the end of the transaction, lines them up; the first to get it wins
    // and the others find her membership when they check again.
    await db.execute(sql`select pg_advisory_xact_lock(hashtext(${`org-create:${personId}`}))`);
    const [existing] = await db
      .select({ id: members.id })
      .from(members)
      .where(eq(members.userId, personId))
      .limit(1);
    if (existing) {
      throw new Forbidden({
        key: "kit.error.alreadyInOrganization",
        message: "The person already belongs to an organization",
      });
    }
    if (!(await isFree(db, input.slug))) {
      throw new Conflict({ key: "kit.error.slugTaken", message: `Address ${input.slug} is taken` });
    }
    const [owner] = await db
      .select({ locale: users.locale, timeZone: users.timeZone })
      .from(users)
      .where(eq(users.id, personId));
    // One form whoever chose it: the language alone (`fr`), as the screen's picker offers it, never a region's tag.
    const chosen = input.defaultLocale ?? owner?.locale ?? ctx.locale;
    const defaultLocale = interfaceLanguage(chosen) ?? chosen;
    const defaultTimeZone = owner?.timeZone ?? ctx.timeZone;
    try {
      await db.insert(organizations).values({
        id: organizationId,
        name: input.name,
        slug: input.slug,
        logo: input.logo ?? null,
        logoColor: input.logoColor?.toLowerCase() ?? null,
        defaultLocale,
        defaultTimeZone,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new Conflict({
          key: "kit.error.slugTaken",
          message: `Address ${input.slug} is taken`,
        });
      }
      throw error;
    }
    const now = new Date();
    await db.insert(members).values({
      id: randomUUID(),
      organizationId,
      userId: personId,
      role: "owner",
      lastOpenedAt: now,
    });
    await db.insert(coreRoleGrants).values({
      organizationId,
      userId: personId,
      scope: "organization",
      scopeId: organizationId,
      role: "owner",
      grantedBy: personId,
    });
    await createSpace(db, { organizationId, template: productSpace, leadId: personId });
    const sessionId = sessionIdOf(ctx);
    if (sessionId) {
      await db
        .update(sessions)
        .set({ activeOrganizationId: organizationId })
        .where(
          and(
            eq(sessions.id, sessionId),
            eq(sessions.userId, personId),
            gt(sessions.expiresAt, now),
          ),
        );
    }
    return {
      id: organizationId,
      name: input.name,
      slug: input.slug,
      defaultLocale,
      defaultTimeZone,
    };
  },
  log: ({ output }) => kitMessage("kit.log.organizationCreated", { name: output.name }),
});

/** The roles of the client side: the agency's customers and, in a company, its business people (ADR 0006). */
const CLIENT_SIDE: ReadonlySet<string> = new Set(["client", "business"]);

/** The faces on the desktop: enough to see the team, few enough to stay on one line. */
const FACES = 6;

const isRole = (value: string): value is Role => (ROLES as readonly string[]).includes(value);

/**
 * Who is in the organization (KO-105, the Team widget): the agency's people and the client side apart, the Owner
 * first, then by arrival. Names and roles only; the screen draws the faces from the names.
 */
const teamSummary = defineOperation({
  ...coreOperationSpecs.teamSummary,
  async run({ ctx }) {
    const db = executorOf(ctx);
    // The permission (`team.members`) was checked before the call, and held by the agency's roles only. The people
    // shown are those who work where the call reaches: on the organization, or in a space of the call (a token
    // limited to one space reaches that one).
    const reached = await spacesOf(ctx);
    const grants = await db
      .select({
        userId: coreRoleGrants.userId,
        scope: coreRoleGrants.scope,
        scopeId: coreRoleGrants.scopeId,
      })
      .from(coreRoleGrants)
      .where(eq(coreRoleGrants.organizationId, ctx.organizationId));
    const here = new Set(
      grants
        .filter((grant) => grant.scope === "organization" || reached.has(grant.scopeId))
        .map((grant) => grant.userId),
    );
    const rows = await db
      .select({ id: users.id, name: users.name, role: members.role, joined: members.createdAt })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .where(eq(members.organizationId, ctx.organizationId))
      .orderBy(asc(members.createdAt), asc(users.name));
    const people = rows.flatMap((row) =>
      isRole(row.role) && here.has(row.id) ? [{ id: row.id, name: row.name, role: row.role }] : [],
    );
    const agency = people.filter((person) => !CLIENT_SIDE.has(person.role));
    const clients = people.filter((person) => CLIENT_SIDE.has(person.role));
    const owners = agency.filter((person) => person.role === "owner");
    const others = agency.filter((person) => person.role !== "owner");
    return {
      count: agency.length,
      people: [...owners, ...others].slice(0, FACES),
      clients: clients.slice(0, FACES),
      clientCount: clients.length,
    };
  },
});

/** The operations about the organization itself: creating it (KO-103) and seeing its people (KO-105). */
export const organizationOperations: readonly AnyOperation[] = [
  checkSlug,
  createOrganization,
  teamSummary,
];
