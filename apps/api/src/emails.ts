import { type Database, organizations, users } from "@koklo/db";
import {
  createFormatter,
  createTranslator,
  kitMessages,
  type MessageRef,
  type ResolvedPreferences,
  resolvePreferences,
} from "@koklo/kit";
import { eq } from "drizzle-orm";
import type { Mailer } from "./auth.ts";
import { kitMessage } from "./messages.ts";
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
      .select({ locale: users.locale, formatRegion: users.formatRegion, timeZone: users.timeZone })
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

/** A sign-in link, in the person's saved language, else the one her browser asks for (KO-024). */
export async function sendSignInLink(
  db: Database,
  mailer: Mailer,
  link: { readonly email: string; readonly url: string; readonly expiresIn: number },
  context: RequestContext,
): Promise<void> {
  const headers = context?.headers ?? context?.request?.headers;
  const preferences = await recipientPreferences(db, {
    email: link.email,
    request: headers ? { headers } : null,
  });
  const body = kitMessage("kit.email.signInLink.body", {
    url: link.url,
    minutes: Math.round(link.expiresIn / 60),
  });
  const subject = kitMessage("kit.email.signInLink.subject");
  await mailer.send(renderEmail({ to: link.email, subject, body }, preferences));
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
 * An invitation, in the invitee's language and time zone: hers if she is already a person of Koklo, else the
 * organization's defaults, else the inviter's browser; its expiry date is shown in that time zone (KO-024).
 */
export function invitationEmailSender(db: Database, mailer: Mailer, publicUrl: string) {
  return async (data: InvitationEmail, request?: Request): Promise<void> => {
    const preferences = await recipientPreferences(db, {
      email: data.email,
      organizationId: data.organization.id,
      request: request ?? null,
    });
    const inviter = data.inviter.user.name;
    const subject = kitMessage("kit.email.invitation.subject", { inviter });
    const body = kitMessage("kit.email.invitation.body", {
      inviter,
      organization: data.organization.name,
      url: `${publicUrl}/?invitation=${data.id}`,
      expiresAt: emailDate(new Date(data.invitation.expiresAt), preferences),
    });
    await mailer.send(renderEmail({ to: data.email, subject, body }, preferences));
  };
}
