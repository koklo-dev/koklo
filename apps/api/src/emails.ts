import { type Database, organizations, users } from "@koklo/db";
import {
  createFormatter,
  createTranslator,
  kitMessages,
  type MailMessage,
  type MessageRef,
  type ResolvedPreferences,
  resolvePreferences,
} from "@koklo/kit";
import { type MailQueue, mailJobOf } from "@koklo/mail";
import { eq } from "drizzle-orm";
import { requestPreferencesOf } from "./preferences.ts";

/**
 * Emails are rendered when they are sent, in the recipient's language and time zone (ADR 0007, KO-024): what the code
 * hands over is a message key and its parameters, never a sentence. Names and titles typed by people stay parameters.
 */

/** Who receives it: an address, maybe a person of Koklo already, maybe in an organization. */
export interface EmailRecipient {
  readonly email: string;
  /** The organization the email is about (an invitation): its defaults apply when the person has not chosen. */
  readonly organizationId?: string | null;
  /** The request that triggers the email, when it is the recipient's own (a sign-in link asked from her browser). */
  readonly request?: Pick<Request, "headers"> | null;
}

/**
 * The recipient's language and time zone, in the order of ADR 0007: her saved values when the address is already a
 * person's, then the organization's defaults, then the request, then `en` and `UTC`.
 */
export async function recipientPreferences(
  db: Database,
  recipient: EmailRecipient,
): Promise<ResolvedPreferences> {
  const [[person], [organization]] = await Promise.all([
    db
      .select({
        locale: users.locale,
        formatRegion: users.formatRegion,
        timeZone: users.timeZone,
        timeZoneAutomatic: users.timeZoneAutomatic,
      })
      .from(users)
      .where(eq(users.email, recipient.email.toLowerCase())),
    recipient.organizationId
      ? db
          .select({
            defaultLocale: organizations.defaultLocale,
            defaultTimeZone: organizations.defaultTimeZone,
          })
          .from(organizations)
          .where(eq(organizations.id, recipient.organizationId))
      : Promise.resolve([]),
  ]);
  const request = recipient.request ? requestPreferencesOf(recipient.request) : null;
  return resolvePreferences({ person, organization, request });
}

/** An instant as the recipient reads it: her locale, her time zone ("21 December 2026 at 10:00"). */
export function emailDate(at: Date, preferences: ResolvedPreferences): string {
  return createFormatter(preferences.locale, preferences.timeZone).dateTime(at, {
    dateStyle: "long",
    timeStyle: "short",
  });
}

/** Every email message lives in the Kit's catalog (`kit.email.*`). */
const translator = createTranslator([kitMessages]);

export interface EmailMessage {
  readonly to: string;
  readonly subject: MessageRef;
  readonly body: MessageRef;
}

/** The subject and body in the recipient's language, rendered now. */
export function renderEmail(
  message: EmailMessage,
  preferences: ResolvedPreferences,
): { to: string; subject: string; text: string } {
  const t = translator.forLocale(preferences.locale);
  return { to: message.to, subject: t(message.subject), text: t(message.body) };
}

/** What Better Auth tells about the request behind an email, when there is one. */
type RequestContext = { readonly headers?: Headers; readonly request?: Request } | undefined;

/**
 * Queues the sign-in email (KO-108). The worker writes and sends it, in the person's saved language, else the one her
 * browser asked for (KO-024), so the request returns whether or not the mail server is up.
 */
export async function sendSignInLink(
  queue: MailQueue,
  link: {
    readonly email: string;
    readonly url: string;
    /** The 6-digit code of the same sign-in, for a person who reads her email on another device. */
    readonly code?: string;
    readonly expiresIn: number;
  },
  context: RequestContext,
): Promise<void> {
  const headers = context?.headers ?? context?.request?.headers;
  await queue.enqueue(
    mailJobOf(
      {
        to: { email: link.email },
        content: {
          template: "signIn",
          url: link.url,
          ...(link.code ? { code: link.code } : {}),
          expiresInMinutes: Math.round(link.expiresIn / 60),
        },
      },
      headers ? requestPreferencesOf({ headers }) : null,
    ),
  );
}

/**
 * The page an invitation's link opens (KO-303 serves it): the one place that knows the address, for the invitation email
 * and for anything else that points to it.
 */
export const invitationUrl = (publicUrl: string, invitationId: string): string =>
  `${publicUrl}/invitation/${encodeURIComponent(invitationId)}`;

/**
 * The invitation email (KO-108, KO-302), as `ctx.mail.send` takes it. The worker writes it in the invitee's language
 * and time zone: hers if she is already a person of Koklo, else the organization's defaults, else the inviter's; its
 * expiry is shown in that zone, and the job is checked again when it runs (a canceled invitation is not announced).
 */
export function invitationMailOf(
  publicUrl: string,
  organizationId: string,
  /** The names typed by people stay parameters, never translated. */
  sender: { readonly inviter: string; readonly organization: string },
  invitation: {
    readonly id: string;
    readonly email: string;
    readonly expiresAt: Date;
    readonly role?: string | null;
    /** The project a client is invited to follow (her email names it). */
    readonly project?: string | null;
  },
): MailMessage {
  return {
    to: { email: invitation.email },
    organizationId,
    content: {
      template: "invitation",
      inviter: sender.inviter,
      organization: sender.organization,
      url: invitationUrl(publicUrl, invitation.id),
      expiresAt: invitation.expiresAt.toISOString(),
      ...(invitation.role ? { role: invitation.role } : {}),
      ...(invitation.project ? { project: invitation.project } : {}),
      invitationId: invitation.id,
    },
  };
}
