import { authSchema, type Database, members } from "@koklo/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink, organization } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import type { ApiConfig } from "./config.ts";
import type { DevLinks } from "./dev-sign-in.ts";
import { invitationEmailSender, sendSignInLink } from "./emails.ts";
import { copyCreatorPreferences } from "./preferences.ts";
import { mayCreateOrganization, organizationAccessControl, organizationRoles } from "./roles.ts";
import {
  grantLegacyRole,
  removeMemberAccess,
  revokeLegacyRole,
  setUpOrganization,
} from "./spaces.ts";

/** Lifetime of a sign-in link (seconds): 10 minutes, single use. */
export const MAGIC_LINK_EXPIRES_IN = 600;

/** Lifetime of an invitation (seconds): 7 days. */
export const INVITATION_EXPIRES_IN = 604_800;

export type Mailer = {
  /** `false`: no email sending configured (the sign-in link is not offered). */
  readonly enabled: boolean;
  send(message: { to: string; subject: string; text: string }): Promise<void>;
};

/**
 * Better Auth, mounted on `/api/auth`: sign-in with GitHub (if configured) or with a link sent by email, sessions
 * in a cookie, organizations (roles above, active organization carried by the session).
 */
export function createAuth(
  config: ApiConfig,
  db: Database,
  mailer: Mailer,
  /** Development only: catches the demo people's sign-in links (`/api/dev/sign-in`, KO-016). */
  devLinks?: DevLinks,
) {
  return betterAuth({
    appName: "Koklo",
    baseURL: config.publicUrl,
    basePath: "/api/auth",
    secret: config.authSecret,
    trustedOrigins: [config.publicUrl],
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
        allowUserToCreateOrganization: async (user) => {
          const rows = await db
            .select({ role: members.role })
            .from(members)
            .where(eq(members.userId, user.id));
          return mayCreateOrganization(rows.map((row) => row.role));
        },
        organizationHooks: organizationHooksOf(db),
        sendInvitationEmail: invitationEmailSender(db, mailer, config.publicUrl),
      }),
      magicLink({
        expiresIn: MAGIC_LINK_EXPIRES_IN,
        storeToken: "hashed",
        sendMagicLink: async (link, ctx) => {
          if (devLinks?.capture(link.email, link.url)) return;
          await sendSignInLink(db, mailer, { ...link, expiresIn: MAGIC_LINK_EXPIRES_IN }, ctx);
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

type MemberEvent = { member: { organizationId: string; userId: string; role: string } };

/**
 * Keeps spaces and grants (ADR 0006) in step with Better Auth's organizations and members: the Product space is
 * created with the organization, led by its creator, and each member's legacy role becomes a scoped grant. The
 * organization's default language and time zone are its creator's confirmed ones (KO-022).
 */
function organizationHooksOf(db: Database) {
  return {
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
    afterUpdateMemberRole: async ({
      member,
      previousRole,
    }: MemberEvent & { previousRole: string }) => {
      await revokeLegacyRole(db, { ...member, role: previousRole });
      await grantLegacyRole(db, member);
    },
    afterRemoveMember: async ({ member }: MemberEvent) => removeMemberAccess(db, member),
  };
}

/** In development, emails are printed in the API's terminal. */
export function consoleMailer(): Mailer {
  return {
    enabled: true,
    send: async ({ to, subject, text }) => {
      console.log(`\n✉️  ${to} — ${subject}\n${text}\n`);
    },
  };
}

export const disabledMailer: Mailer = {
  enabled: false,
  send: async () => {
    throw new Error("No e-mail sending configured.");
  },
};
