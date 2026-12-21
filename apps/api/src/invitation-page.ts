import { type PublicInvitation, ROLES, type Role } from "@koklo/contract";
import {
  type Database,
  invitations,
  members,
  organizations,
  projectClientInvitations,
  users,
} from "@koklo/db";
import type { MailQueue } from "@koklo/mail";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { inviterManagesProject, inviterStands } from "./inviter-standing.ts";
import { clientAddressOf } from "./limits/auth-limits.ts";
import type { Limits } from "./limits/config.ts";
import type { RateLimitStore } from "./limits/rate-limit-store.ts";

/** One hour between two requests for the same invitation: a click repeated does not become a stream of emails. */
const ASK_COOLDOWN_SECONDS = 3600;

/** Requests for a new invitation one organization receives in a day, whoever asks (a budget of its own). */
const ASK_PER_ORGANIZATION = { limit: 10, windowSeconds: 86_400 } as const;

const isRole = (value: string | null): value is Role =>
  value !== null && (ROLES as readonly string[]).includes(value);

/** The same answer for an id that is no invitation, so the page cannot be used to look for them. */
const UNAVAILABLE: PublicInvitation = {
  state: "unavailable",
  email: null,
  role: null,
  organization: null,
  inviter: null,
  expiresAt: null,
};

export interface InvitationPageDeps {
  readonly db: Database;
  readonly rateLimits: RateLimitStore;
  readonly limits: Pick<
    Limits,
    "invitationPage" | "authEmailAddress" | "invitationsPerOrganization"
  >;
  readonly publicUrl: string;
  readonly mailQueue?: MailQueue | undefined;
}

/**
 * What the page of an invitation's link may tell someone who holds the id (KO-303): the board's own lines, nothing
 * else. The id is a random UUID, so it is the secret; an id that is none, a canceled, a refused and an accepted
 * invitation reveal nothing of the organization, and the invited address shows only while the link can still be used.
 */
export async function publicInvitationOf(
  db: Database,
  invitationId: string,
  now: Date = new Date(),
): Promise<PublicInvitation> {
  if (!z.uuid().safeParse(invitationId).success) return UNAVAILABLE;
  const [row] = await db
    .select({
      email: invitations.email,
      role: invitations.role,
      status: invitations.status,
      expiresAt: invitations.expiresAt,
      organization: organizations.name,
      logo: organizations.logo,
      logoColor: organizations.logoColor,
      inviter: users.name,
      inviterMember: members.id,
      inviterRole: members.role,
      projectId: projectClientInvitations.projectId,
    })
    .from(invitations)
    .innerJoin(organizations, eq(organizations.id, invitations.organizationId))
    .leftJoin(users, eq(users.id, invitations.inviterId))
    // The inviter's name only while she is still in the organization.
    .leftJoin(
      members,
      and(
        eq(members.organizationId, invitations.organizationId),
        eq(members.userId, invitations.inviterId),
      ),
    )
    .leftJoin(projectClientInvitations, eq(projectClientInvitations.invitationId, invitations.id))
    .where(eq(invitations.id, invitationId));
  if (!row) return UNAVAILABLE;
  if (row.status === "accepted") return { ...UNAVAILABLE, state: "accepted" };
  if (row.status !== "pending") return { ...UNAVAILABLE, state: "canceled" };
  // A client's invitation whose project is gone (its line went with it) opens nothing.
  if (row.projectId === null && (row.role === "client" || row.role === "business")) {
    return { ...UNAVAILABLE, state: "canceled" };
  }
  // Sent by someone who left or lost the right to invite: the link opens nothing.
  const stands =
    row.projectId === null
      ? inviterStands(row.role, row.inviterRole)
      : inviterManagesProject(row.inviterRole);
  if (!stands) return { ...UNAVAILABLE, state: "canceled" };
  const expired = row.expiresAt.getTime() <= now.getTime();
  return {
    state: expired ? "expired" : "pending",
    email: expired ? null : row.email.toLowerCase(),
    role: isRole(row.role) ? row.role : null,
    organization: { name: row.organization, logo: row.logo, logoColor: row.logoColor },
    inviter: row.inviterMember ? row.inviter : null,
    expiresAt: row.expiresAt.toISOString(),
  };
}

/** Who gets the request for a new invitation: the person who sent it, else the Owners of the organization. */
async function askedPeople(db: Database, organizationId: string, inviterId: string) {
  const people = await db
    .select({ userId: members.userId, role: members.role })
    .from(members)
    .where(eq(members.organizationId, organizationId))
    .orderBy(asc(members.createdAt));
  const inviter = people.find((person) => person.userId === inviterId);
  return inviter ? [inviter.userId] : people.filter((p) => p.role === "owner").map((p) => p.userId);
}

/**
 * "Ask the team for a new invitation" (`FinInvitationExpiree`): a mail to whoever sent the expired invitation, and
 * nothing else. It never changes the invitation (sending it again is the team's `team.resendInvitation`), and it
 * answers the same whatever the id, whether the mail went or was held back by a limit, so nobody learns anything from
 * it. Held back: once an hour per invitation, and by a small daily budget of requests per organization, apart from the one of the invitation emails.
 */
async function askForNewInvitation(deps: InvitationPageDeps, invitationId: string): Promise<void> {
  if (!deps.mailQueue || !z.uuid().safeParse(invitationId).success) return;
  const [row] = await deps.db
    .select({
      email: invitations.email,
      status: invitations.status,
      expiresAt: invitations.expiresAt,
      organizationId: invitations.organizationId,
      inviterId: invitations.inviterId,
      organization: organizations.name,
    })
    .from(invitations)
    .innerJoin(organizations, eq(organizations.id, invitations.organizationId))
    .where(eq(invitations.id, invitationId));
  if (!row || row.status !== "pending" || row.expiresAt.getTime() > Date.now()) return;
  const cooldown = await deps.rateLimits.hit(`invitation:ask:${invitationId}`, {
    limit: 1,
    windowSeconds: ASK_COOLDOWN_SECONDS,
  });
  if (!cooldown.allowed) return;
  // Its own small budget per organization: a refusal here never spends the budget `team.invite` shares.
  const ofDay = await deps.rateLimits.hit(
    `invitation:ask-organization:${row.organizationId}`,
    ASK_PER_ORGANIZATION,
  );
  if (!ofDay.allowed) return;
  const email = row.email.toLowerCase();
  const target = (await askedPeople(deps.db, row.organizationId, row.inviterId)).slice(0, 3);
  for (const userId of target) {
    try {
      await deps.mailQueue.enqueue({
        to: { userId },
        organizationId: row.organizationId,
        content: {
          template: "notice",
          subject: { key: "kit.email.invitationAsk.subject", params: { email } },
          body: {
            key: "kit.email.invitationAsk.body",
            params: { email, organization: row.organization },
          },
          action: {
            label: { key: "kit.email.invitationAsk.action" },
            url: `${deps.publicUrl}/?w=team&f=team`,
          },
        },
      });
    } catch {
      // The request is answered like the others: the person can ask again later, or write to the team.
    }
  }
}

/**
 * The two public routes of the invitation page (KO-303), served before anyone is signed in. Both are limited per
 * client address, and neither takes an address from the request: the page signs her in with the address it shows.
 */
export function invitationPageRoutes(deps: InvitationPageDeps): Hono {
  const routes = new Hono();
  const limited = async (request: Request, socket: string | undefined, route: string) => {
    const hit = await deps.rateLimits.hit(
      `invitation-page:${route}:${clientAddressOf(request, socket)}`,
      deps.limits.invitationPage,
    );
    return hit.allowed ? undefined : hit.retryAfterSeconds;
  };
  const refuse = (seconds: number) =>
    new Response(
      JSON.stringify({ code: "RATE_LIMITED", key: "kit.error.rateLimited", params: { seconds } }),
      {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": String(seconds) },
      },
    );
  const socketOf = (env: unknown) =>
    (env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket
      ?.remoteAddress;

  routes.get("/api/invitations/:id", async (c) => {
    const wait = await limited(c.req.raw, socketOf(c.env), "view");
    if (wait !== undefined) return refuse(wait);
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
    return c.json(await publicInvitationOf(deps.db, c.req.param("id")));
  });

  routes.post("/api/invitations/:id/ask", async (c) => {
    const wait = await limited(c.req.raw, socketOf(c.env), "ask");
    if (wait !== undefined) return refuse(wait);
    await askForNewInvitation(deps, c.req.param("id"));
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
    return c.json({ ok: true });
  });
  return routes;
}
