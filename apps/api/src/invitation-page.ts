import { type PublicInvitation, ROLES, type Role } from "@koklo/contract";
import {
  type Database,
  invitations,
  members,
  organizations,
  projectClientInvitations,
  projects,
  users,
} from "@koklo/db";
import { type MailQueue, mailJobOf } from "@koklo/mail";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { CLIENT_CODE_EXPIRES_IN, type CodeKind } from "./auth.ts";
import { inviterManagesProject, inviterStands } from "./inviter-standing.ts";
import { clientAddressOf } from "./limits/auth-limits.ts";
import type { Limits, RateLimitRule } from "./limits/config.ts";
import type { RateLimitStore } from "./limits/rate-limit-store.ts";
import { requestPreferencesOf } from "./preferences.ts";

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
  project: null,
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
  /** Issues the 6-digit code of an address (Better Auth's email code, KO-305); absent where nothing can be sent. */
  readonly issueCode?: ((email: string, kind: CodeKind) => Promise<string>) | undefined;
}

/** A client who asks for her code again waits this long (the screen counts it down too). */
export const CODE_COOLDOWN_SECONDS = 60;

/** Codes one client address may ask for from the invitation page: its own budget, apart from the page's reads. */
const CODE_PER_CLIENT_ADDRESS = { limit: 10, windowSeconds: 900 } as const;

/** Codes one client address (the network's) may ask for in a window of the page's limit. */
const CODE_PER_IP = 10;

/** The answer of the code route when a limit holds the request back: the page's own 429, translated by its key. */
class CodeRefused extends Error {
  readonly seconds: number;
  constructor(seconds: number) {
    super("Too many codes asked");
    this.seconds = seconds;
  }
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
      project: projects.name,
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
    .leftJoin(projects, eq(projects.id, projectClientInvitations.projectId))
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
    project: row.project,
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
 * "Recevoir mon code" (`FinMarieInvitation`, KO-305): sends the 6-digit code to the address the client's invitation is
 * written for, and to no other (the request carries no address: the invitation's id, a random UUID, is all it takes). It
 * answers the same whatever the id (unknown, canceled, expired, a team's invitation): nothing is sent then, and nobody
 * learns anything. A real invitation holder may be told to wait: a minute between two codes, and the sign-in emails'
 * hourly budget of the address, which the team's link shares.
 */
async function sendClientCode(deps: InvitationPageDeps, invitationId: string, request: Request) {
  if (!deps.mailQueue || !deps.issueCode) return;
  const invitation = await publicInvitationOf(deps.db, invitationId);
  if (
    invitation.state !== "pending" ||
    (invitation.role !== "client" && invitation.role !== "business") ||
    !invitation.email ||
    !invitation.organization
  ) {
    return;
  }
  const email = invitation.email.toLowerCase();
  const cooldown = await deps.rateLimits.hit(`invitation:code-cooldown:${email}`, {
    limit: 1,
    windowSeconds: CODE_COOLDOWN_SECONDS,
  });
  if (!cooldown.allowed) throw new CodeRefused(cooldown.retryAfterSeconds);
  const ofAddress = await deps.rateLimits.hit(
    `invitation:code-address:${email}`,
    CODE_PER_CLIENT_ADDRESS,
  );
  if (!ofAddress.allowed) throw new CodeRefused(ofAddress.retryAfterSeconds);
  // The same hourly budget as the sign-in emails of that address, whichever door asks.
  const hourly = await deps.rateLimits.hit(
    `auth:link-address:${email}`,
    deps.limits.authEmailAddress,
  );
  if (!hourly.allowed) throw new CodeRefused(hourly.retryAfterSeconds);
  const code = await deps.issueCode(email, "client");
  const [row] = await deps.db
    .select({ organizationId: invitations.organizationId })
    .from(invitations)
    .where(eq(invitations.id, invitationId));
  await deps.mailQueue.enqueue(
    mailJobOf(
      {
        to: { email },
        ...(row ? { organizationId: row.organizationId } : {}),
        content: {
          template: "clientCode",
          organization: invitation.organization.name,
          code,
          expiresInMinutes: CLIENT_CODE_EXPIRES_IN / 60,
        },
      },
      requestPreferencesOf(request),
    ),
  );
}

/**
 * The public routes of the invitation page (KO-303), served before anyone is signed in. All are limited per
 * client address, and none takes an address from the request: the page signs her in with the address it shows.
 */
export function invitationPageRoutes(deps: InvitationPageDeps): Hono {
  const routes = new Hono();
  const limited = async (
    request: Request,
    socket: string | undefined,
    route: string,
    rule: RateLimitRule = deps.limits.invitationPage,
  ) => {
    const hit = await deps.rateLimits.hit(
      `invitation-page:${route}:${clientAddressOf(request, socket)}`,
      rule,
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

  routes.post("/api/invitations/:id/code", async (c) => {
    // Asking for a code sends an email: far fewer per client address than reading a page (0 still turns the limit off).
    const wait = await limited(c.req.raw, socketOf(c.env), "code", {
      limit: Math.min(CODE_PER_IP, deps.limits.invitationPage.limit),
      windowSeconds: deps.limits.invitationPage.windowSeconds,
    });
    if (wait !== undefined) return refuse(wait);
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
    try {
      await sendClientCode(deps, c.req.param("id"), c.req.raw);
    } catch (error) {
      if (error instanceof CodeRefused) return refuse(error.seconds);
      throw error;
    }
    return c.json({ ok: true });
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
