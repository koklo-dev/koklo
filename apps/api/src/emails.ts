import { type Database, organizations, users } from "@koklo/db";
import {
  createFormatter,
  createTranslator,
  kitMessages,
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

/** What Better Auth gives about an invitation; the names stay parameters, never translated. */
export interface InvitationEmail {
  readonly id: string;
  readonly email: string;
  readonly organization: { readonly id: string; readonly name: string };
  readonly inviter: { readonly user: { readonly name: string } };
  readonly invitation: { readonly expiresAt: Date };
}

/**
 * Queues an invitation (KO-108). The worker writes it in the invitee's language and time zone: hers if she is already a
 * person of Koklo, else the organization's defaults, else the inviter's browser; its expiry is shown in that zone.
 */
export function invitationEmailSender(queue: MailQueue, publicUrl: string) {
  return async (data: InvitationEmail, request?: Request): Promise<void> => {
    await queue.enqueue(
      mailJobOf(
        {
          to: { email: data.email },
          organizationId: data.organization.id,
          content: {
            template: "invitation",
            inviter: data.inviter.user.name,
            organization: data.organization.name,
            url: `${publicUrl}/?invitation=${data.id}`,
            expiresAt: new Date(data.invitation.expiresAt).toISOString(),
            invitationId: data.id,
          },
        },
        request ? requestPreferencesOf(request) : null,
      ),
    );
  };
}
