import { authSchema, type Database, members } from "@koklo/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink, organization } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import type { ApiConfig } from "./config.ts";
import type { DevLinks } from "./dev-sign-in.ts";
import { copyCreatorPreferences } from "./preferences.ts";
import { mayCreateOrganization, organizationAccessControl, organizationRoles } from "./roles.ts";
import {
  grantLegacyRole,
  removeMemberAccess,
  revokeLegacyRole,
  setUpOrganization,
} from "./spaces.ts";

/** Durée de vie d'un lien de connexion (secondes) : 10 minutes, usage unique. */
export const MAGIC_LINK_EXPIRES_IN = 600;

/** Durée de vie d'une invitation (secondes) : 7 jours. */
export const INVITATION_EXPIRES_IN = 604_800;

export type Mailer = {
  /** `false` : aucun envoi d'e-mail configuré (le lien de connexion n'est pas proposé). */
  readonly enabled: boolean;
  send(message: { to: string; subject: string; text: string }): Promise<void>;
};

/**
 * Better Auth, monté sur `/api/auth` : connexion avec GitHub (si configurée) ou par lien envoyé par e-mail, sessions
 * en cookie, organisations (rôles ci-dessus, organisation active portée par la session).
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
        sendInvitationEmail: async ({ id, email, organization, inviter }) => {
          await mailer.send({
            to: email,
            subject: `${inviter.user.name} vous invite sur Koklo`,
            text: `${inviter.user.name} vous invite à rejoindre ${organization.name} sur Koklo : ${config.publicUrl}/?invitation=${id}`,
          });
        },
      }),
      magicLink({
        expiresIn: MAGIC_LINK_EXPIRES_IN,
        storeToken: "hashed",
        sendMagicLink: async ({ email, url }) => {
          if (devLinks?.capture(email, url)) return;
          await mailer.send({
            to: email,
            subject: "Votre lien de connexion à Koklo",
            text: `Pour vous connecter à Koklo, ouvrez ce lien (valable 10 minutes) : ${url}`,
          });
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

/** En développement, les e-mails s'affichent dans le terminal de l'API. */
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
    throw new Error("Aucun envoi d'e-mail configuré.");
  },
};
