import { createHash } from "node:crypto";
import {
  CLIENT_CODE_ATTEMPTS,
  CLIENT_CODE_EXPIRES_IN,
  LogoColor,
  OrganizationLogo,
} from "@koklo/contract";
import { authSchema, type Database, invitations, users } from "@koklo/db";
import { slugSchema } from "@koklo/kit";
import type { MailQueue, MailTransport } from "@koklo/mail";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { emailOTP, magicLink, organization } from "better-auth/plugins";
import { and, eq, gt, sql } from "drizzle-orm";
import type { ApiConfig } from "./config.ts";
import type { DevLinks } from "./dev-sign-in.ts";
import { sendSignInLink } from "./emails.ts";
import type { RateLimitRule } from "./limits/config.ts";
import { pgRateLimitStore } from "./limits/rate-limit-store.ts";
import { copyCreatorPreferences } from "./preferences.ts";
import { organizationAccessControl, organizationRoles } from "./roles.ts";
import { grantLegacyRole, removeMemberAccess, setUpOrganization } from "./spaces.ts";

/** Lifetime of a sign-in link and of its 6-digit code (seconds): 15 minutes, single use (KO-101). */
export const MAGIC_LINK_EXPIRES_IN = 900;

/**
 * The code a client types (KO-305) lives 10 minutes and allows 5 tries; the team's code (above) lives as long as its
 * link and allows 3. Better Auth holds one setting for all of them: the most generous is set there, and each code is
 * tuned to its own rule when it is issued (see `tuneCode`).
 */
export { CLIENT_CODE_ATTEMPTS, CLIENT_CODE_EXPIRES_IN };
export const TEAM_CODE_ATTEMPTS = 3;

/** Lifetime of an invitation (seconds): 7 days. */
export const INVITATION_EXPIRES_IN = 604_800;

/** Sign-in emails one address may ask for: 5 an hour, on top of the limit per client address. */
export const DEFAULT_EMAILS_PER_ADDRESS: RateLimitRule = { limit: 5, windowSeconds: 3600 };

/** Sends an email now (the GDPR export job, already off the request). Better Auth's emails go through the queue. */
export type Mailer = MailTransport;

/** The error code of a refused sign-up on an instance that is open to invitations only. */
export const SIGNUP_CLOSED = "SIGNUP_CLOSED";

/**
 * Better Auth endpoints that send or check an email code on their own. Koklo sends one email holding the link and the
 * code (below), so these stay closed: the only way to type a code is `/sign-in/email-otp`.
 */
const CLOSED_EMAIL_OTP_PATHS = [
  "/email-otp/send-verification-otp",
  "/email-otp/check-verification-otp",
  "/email-otp/verify-email",
  "/email-otp/request-password-reset",
  "/email-otp/reset-password",
  "/forget-password/email-otp",
  "/email-otp/request-email-change",
  "/email-otp/change-email",
];

/**
 * Better Auth's own ways to change the active organization of the session and to change the team. Closed: the pick
 * goes through `team.setActiveOrganization`, changing a role, removing a member or leaving go through
 * `team.changeRole` and `team.removeMember`, and inviting and canceling an invitation go through `team.invite` and
 * `team.cancelInvitation`: they keep the Owner rules, the scoped grants and the agent access in step, refuse a person
 * who is already in or already invited, and serve the three doors alike. Accepting and refusing an invitation (KO-303)
 * go through `team.acceptInvitation` and `team.declineInvitation` too: the plugin's route flips `pending` to
 * `accepted` and creates the member in two steps outside any lock, which could leave an accepted invitation with no
 * member beside a cancel or a new invitation for the same address; the operation does the checks and both writes in
 * one transaction under the team's lock. The page of the link reads the invitation through `GET /api/invitations/:id`.
 */
const CLOSED_ORGANIZATION_PATHS = [
  "/organization/set-active",
  "/organization/update-member-role",
  "/organization/remove-member",
  "/organization/leave",
  "/organization/invite-member",
  "/organization/cancel-invitation",
  "/organization/accept-invitation",
  "/organization/reject-invitation",
  "/organization/get-invitation",
  "/organization/list-user-invitations",
  // Reads that show a role-blind list of invitations and members: `team.members` shows the invitations to the people who
  // manage the team only, and the Team app uses nothing else.
  "/organization/list-invitations",
  "/organization/get-full-organization",
  // Reads of the plugin that list or describe the organization's people: a client (KO-304) is a member of the
  // organization and must see only the project shared with her, so none of them stays open. The app reads the
  // organization, the role and the people through operations (`me.get`, `team.members`).
  "/organization/list-members",
  "/organization/get-active-member",
  "/organization/get-active-member-role",
  "/organization/get-organization",
  "/organization/has-permission",
  "/organization/list-roles",
];

/**
 * Better Auth, mounted on `/api/auth`: sign-in with GitHub (if configured) or with an email (one message holding a
 * link and a 6-digit code, KO-101), sessions in a cookie, organizations (roles above, active organization carried by
 * the session). One account per email address: GitHub signs in to the account of the same verified address.
 */
export function createAuth(
  config: ApiConfig,
  db: Database,
  mailQueue: MailQueue,
  /** Development only: catches the demo people's sign-in links (`/api/dev/sign-in`, KO-016). */
  devLinks?: DevLinks,
  /** Whether sign-in emails can be sent: a person may unlink GitHub only while another way in remains. */
  emailSignIn = true,
  /** Sign-in emails per email address (`KOKLO_RATE_LIMIT_AUTH_EMAIL_PER_HOUR`, KO-026); limit 0 turns it off. */
  emailsPerAddress: RateLimitRule = DEFAULT_EMAILS_PER_ADDRESS,
) {
  const addressBudget = pgRateLimitStore(db);
  const codes: { issue?: (email: string, kind: CodeKind) => Promise<string | undefined> } = {};
  const auth = betterAuth({
    appName: "Koklo",
    baseURL: config.publicUrl,
    basePath: "/api/auth",
    secret: config.authSecret,
    trustedOrigins: [config.publicUrl],
    disabledPaths: [...CLOSED_EMAIL_OTP_PATHS, ...CLOSED_ORGANIZATION_PATHS],
    account: {
      // The same verified address is the same person: signing in with GitHub lands in the account created by email
      // (and the other way round). An unverified GitHub address never links: it would let anyone who adds an address
      // to their GitHub profile enter that account.
      accountLinking: {
        enabled: true,
        trustedProviders: [],
        // A signed-in person who links GitHub from Settings may use another address there: she proves both accounts.
        allowDifferentEmails: true,
        allowUnlinkingAll: emailSignIn,
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (config.signup !== "invite-only") return;
            if (await hasPendingInvitation(db, user.email)) return;
            throw new APIError("FORBIDDEN", {
              code: SIGNUP_CLOSED,
              message: "This instance is open to invited people only",
            });
          },
        },
      },
      session: {
        // A link and its code are one sign-in: once one of them opened a session, the other is worth nothing.
        create: {
          after: async (session) => {
            const [person] = await db
              .select({ email: users.email })
              .from(users)
              .where(eq(users.id, session.userId));
            if (person) await revokeSignInCredentials(db, person.email);
          },
        },
      },
    },
    hooks: {
      // A wrong code says how many tries are left, read from the stored count: a reloaded page knows where she stands.
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email-otp") return;
        const returned = ctx.context.returned;
        if (!(returned instanceof APIError) || returned.body?.code !== "INVALID_OTP") return;
        const email = String(
          (ctx.body as { email?: unknown } | undefined)?.email ?? "",
        ).toLowerCase();
        const left = await attemptsLeft(db, email);
        if (left === undefined) return;
        throw new APIError("BAD_REQUEST", { ...returned.body, attemptsLeft: left });
      }),
    },
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    socialProviders: config.githubLogin
      ? {
          github: {
            clientId: config.githubLogin.clientId,
            clientSecret: config.githubLogin.clientSecret,
          },
        }
      : {},
    plugins: [
      organization({
        ac: organizationAccessControl,
        roles: organizationRoles,
        creatorRole: "owner",
        invitationExpiresIn: INVITATION_EXPIRES_IN,
        cancelPendingInvitationsOnReInvite: true,
        // An organization is created through `team.createOrganization` only (KO-103): it holds the rules, here or on the
        // plugin's own routes nobody creates one.
        allowUserToCreateOrganization: false,
        organizationHooks: organizationHooksOf(db),
      }),
      magicLink({
        expiresIn: MAGIC_LINK_EXPIRES_IN,
        storeToken: "hashed",
        sendMagicLink: async (link, ctx) => {
          if (devLinks?.capture(link.email, link.url)) return;
          const email = link.email.toLowerCase();
          // One address cannot be flooded with emails, whoever asks (the client address has its own limit, KO-026).
          const hit = await addressBudget.hit(`auth:link-address:${email}`, emailsPerAddress);
          if (!hit.allowed)
            throw new APIError(
              "TOO_MANY_REQUESTS",
              {
                code: "RATE_LIMITED",
                message: "Too many sign-in emails for this address",
                key: "kit.error.rateLimited",
                params: { seconds: hit.retryAfterSeconds },
              },
              { "retry-after": String(hit.retryAfterSeconds) },
            );
          // The screen says "check your mailbox" whoever types, and the code box behaves the same: an address that may
          // not enter gets a code too (nobody receives it), so wrong tries end in the same TOO_MANY_ATTEMPTS.
          const allowed = await mayReceiveLink(db, config, email);
          // The code of the same email, typed on another device. A new request replaces the code and the older links.
          const code = await codes.issue?.(email, "team");
          await revokeOlderLinks(db, email);
          if (!allowed) return;
          await sendSignInLink(
            mailQueue,
            { ...link, email, ...(code ? { code } : {}), expiresIn: MAGIC_LINK_EXPIRES_IN },
            ctx,
          );
        },
      }),
      emailOTP({
        otpLength: 6,
        expiresIn: MAGIC_LINK_EXPIRES_IN,
        storeOTP: "hashed",
        allowedAttempts: CLIENT_CODE_ATTEMPTS,
        // The code is created with the link (above), or for a client by her invitation's page (`issueCode`), never sent
        // on its own: see CLOSED_EMAIL_OTP_PATHS.
        sendVerificationOTP: async () => {
          throw new APIError("NOT_FOUND");
        },
      }),
    ],
  });
  const issueCode = async (email: string, kind: CodeKind): Promise<string | undefined> => {
    const address = email.toLowerCase();
    // One address, one code at a time: the two kinds share Better Auth's single stored code per address, so issuing,
    // tuning and the client marker happen under one lock (the plugin's own writes use other connections).
    return withAddressLock(db, address, async () => {
      // The team's link never replaces a client's code that is waiting: the link goes out without a code.
      if (kind === "team" && (await clientCodePending(db, address))) return undefined;
      const code = await auth.api.createVerificationOTP({
        body: { email: address, type: "sign-in" },
      });
      await tuneCode(db, address, kind, code);
      return code;
    });
  };
  codes.issue = issueCode;
  // `issueCode` is what the page of a client's invitation calls to send her code (KO-305).
  return Object.assign(auth, { issueCode });
}

/** Whose code it is: the team's (sent with its link) or a client's (typed alone). */
export type CodeKind = "team" | "client";

/** The identifier under which Better Auth keeps an address's sign-in code. */
const codeIdentifier = (email: string) => `sign-in-otp-${email}`;

/** Marks an address whose stored code is a client's: the team's link leaves it alone while it lives. */
const clientMarker = (email: string) => `client-code-${email}`;

/** Runs `work` holding the address's advisory lock, so two codes for one address are never issued at once. */
async function withAddressLock<T>(db: Database, email: string, work: () => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`sign-in-code:${email}`}, 0))`,
    );
    return work();
  });
}

async function clientCodePending(db: Database, email: string): Promise<boolean> {
  const result = await db.execute(sql`
    select 1 from verifications
    where identifier = ${clientMarker(email)} and expires_at > now()`);
  return result.rows.length > 0;
}

/** The tries left of the stored code of an address (Better Auth counts the wrong ones after the last colon). */
async function attemptsLeft(db: Database, email: string): Promise<number | undefined> {
  const result = await db.execute<{ used: string | null }>(sql`
    select substring(value from ':([0-9]+)$') as used from verifications
    where identifier = ${codeIdentifier(email)}`);
  const used = result.rows[0]?.used;
  return used === null || used === undefined
    ? undefined
    : Math.max(0, CLIENT_CODE_ATTEMPTS - Number(used));
}

/** Better Auth's own hash of a stored code (SHA-256, base64url without padding). */
export const hashOfCode = (code: string) => createHash("sha256").update(code).digest("base64url");

/**
 * Gives the code just issued the life and the tries of its kind. Better Auth stores the code hashed, with the number of
 * wrong tries after the last colon (`<hash>:<tries>`) and refuses at its own `allowedAttempts`: starting the team's count
 * at 2 leaves it 3 of the 5, and the client's expiry is shortened to 10 minutes. Only the row holding this very code is
 * touched, and the client's marker is set or cleared with it.
 */
async function tuneCode(db: Database, email: string, kind: CodeKind, code: string): Promise<void> {
  const used = kind === "team" ? CLIENT_CODE_ATTEMPTS - TEAM_CODE_ATTEMPTS : 0;
  const lifetime = kind === "team" ? MAGIC_LINK_EXPIRES_IN : CLIENT_CODE_EXPIRES_IN;
  const expiresAt = new Date(Date.now() + lifetime * 1000);
  await db.execute(sql`
    update verifications
    set value = regexp_replace(value, ':[0-9]+$', ${`:${used}`}),
        expires_at = ${expiresAt}
    where identifier = ${codeIdentifier(email)} and value like ${`${hashOfCode(code)}:%`}`);
  await db.execute(sql`delete from verifications where identifier = ${clientMarker(email)}`);
  if (kind === "client") {
    await db.execute(sql`
      insert into verifications (id, identifier, value, expires_at, created_at, updated_at)
      values (${crypto.randomUUID()}, ${clientMarker(email)}, 'client', ${expiresAt}, now(), now())`);
  }
}

/** Whether an address may sign in here: always on an open instance, else a known person or an invited address. */
async function mayReceiveLink(db: Database, config: ApiConfig, email: string): Promise<boolean> {
  if (config.signup !== "invite-only") return true;
  const [known] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  return known !== undefined || (await hasPendingInvitation(db, email));
}

/** An invitation to this address that is still waiting and has not expired. */
async function hasPendingInvitation(db: Database, email: string): Promise<boolean> {
  const [invitation] = await db
    .select({ id: invitations.id })
    .from(invitations)
    .where(
      and(
        sql`lower(${invitations.email}) = ${email.toLowerCase()}`,
        eq(invitations.status, "pending"),
        gt(invitations.expiresAt, new Date()),
      ),
    );
  return invitation !== undefined;
}

/** The email a stored sign-in link belongs to (its token is hashed, so the email is read from its record). */
const linkEmail = sql`case when v.identifier like 'magic-link:%' then lower(v.value::json->>'email') end`;

/** Asking again replaces what was asked before: only the newest link of an address stays valid. */
async function revokeOlderLinks(db: Database, email: string): Promise<void> {
  await db.execute(sql`
    delete from verifications v
    where ${linkEmail} = ${email}
      and v.created_at < (
        select max(w.created_at) from verifications w
        where case when w.identifier like 'magic-link:%' then lower(w.value::json->>'email') end = ${email}
      )`);
}

/** Every link and code still waiting for this address. */
async function revokeSignInCredentials(db: Database, email: string): Promise<void> {
  const address = email.toLowerCase();
  await db.execute(sql`
    delete from verifications v
    where ${linkEmail} = ${address} or v.identifier in (${codeIdentifier(address)}, ${clientMarker(address)})`);
}

export type Auth = ReturnType<typeof createAuth>;

type OrganizationFields = {
  slug?: unknown;
  logo?: unknown;
  logoColor?: unknown;
};

/**
 * The rules of `team.createOrganization` for the plugin's own routes: a well-formed address that is not one of the
 * application's routes, a logo that is a small picture kept in the row (never a link the pages would load), a colour.
 * Absent fields are not touched; an empty logo removes it.
 */
function refuseInvalidOrganization({ slug, logo, logoColor }: OrganizationFields): void {
  const invalid = (field: string) =>
    new APIError("BAD_REQUEST", { code: "INVALID_ORGANIZATION", message: `Invalid ${field}` });
  if (slug !== undefined && !slugSchema.safeParse(slug).success) throw invalid("address");
  if (
    logo !== undefined &&
    logo !== null &&
    logo !== "" &&
    !OrganizationLogo.safeParse(logo).success
  )
    throw invalid("logo");
  if (logoColor !== undefined && logoColor !== null && !LogoColor.safeParse(logoColor).success)
    throw invalid("logo colour");
}

type MemberEvent = { member: { organizationId: string; userId: string; role: string } };

/**
 * Keeps spaces and grants (ADR 0006) in step with Better Auth's organizations and members: the Product space is
 * created with the organization, led by its creator, and each member's legacy role becomes a scoped grant. The
 * organization's default language and time zone are its creator's confirmed ones (KO-022).
 */
function organizationHooksOf(db: Database) {
  return {
    beforeCreateOrganization: async ({ organization }: { organization: OrganizationFields }) => {
      refuseInvalidOrganization(organization);
    },
    beforeUpdateOrganization: async ({ organization }: { organization: OrganizationFields }) => {
      refuseInvalidOrganization(organization);
    },
    afterCreateOrganization: async ({
      organization,
      user,
    }: {
      organization: { id: string };
      user: { id: string };
    }) => {
      await setUpOrganization(db, { id: organization.id, creatorId: user.id });
      await copyCreatorPreferences(db, { id: organization.id, creatorId: user.id });
    },
    afterAddMember: async ({ member }: MemberEvent) => grantLegacyRole(db, member),
    afterAcceptInvitation: async ({ member }: MemberEvent) => grantLegacyRole(db, member),
    afterRemoveMember: async ({ member }: MemberEvent) => removeMemberAccess(db, member),
  };
}
