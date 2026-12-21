import {
  bindMessages,
  createFormatter,
  createTranslator,
  type MailContent,
  type MessageCatalog,
  type ResolvedPreferences,
  textDirection,
} from "@koklo/kit";
import { render } from "@react-email/render";
import type { ReactElement } from "react";
import type { MailBrand } from "./brand.ts";
import { kitMessages } from "./catalog.ts";
import { ClientCodeEmail } from "./templates/client-code.tsx";
import { ClientInvitationEmail } from "./templates/client-invitation.tsx";
import { InvitationEmail } from "./templates/invitation.tsx";
import type { TemplateContext } from "./templates/layout.tsx";
import { NoticeEmail } from "./templates/notice.tsx";
import { SignInEmail } from "./templates/sign-in.tsx";

export interface RenderedMail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

export interface RenderOptions {
  /** The address the email goes to (shown in the footer). */
  readonly email: string;
  readonly preferences: ResolvedPreferences;
  readonly brand: MailBrand;
  /** The catalogs a `notice` may draw from: the Kit's, then every installed module's. */
  readonly catalogs?: readonly MessageCatalog[];
}

interface Email {
  readonly subject: string;
  readonly element: ReactElement;
}

/** A module's email: its words come from the catalogs, in the recipient's language. */
function noticeOf(
  content: Extract<MailContent, { template: "notice" }>,
  context: TemplateContext,
  { preferences, catalogs }: RenderOptions,
): Email {
  const t = createTranslator([kitMessages, ...(catalogs ?? [])]).forLocale(preferences.locale);
  const subject = t(content.subject);
  const action = content.action && { label: t(content.action.label), url: content.action.url };
  return {
    subject,
    element: (
      <NoticeEmail context={context} subject={subject} body={t(content.body)} action={action} />
    ),
  };
}

/** A client's own emails (KO-305): the agency's voice, no Koklo footer. */
function isClientSide(content: MailContent): boolean {
  return (
    content.template === "clientCode" ||
    (content.template === "invitation" &&
      (content.role === "client" || content.role === "business"))
  );
}

/** The subject and the React tree of one email, in the recipient's language and time zone. */
function emailOf(content: MailContent, context: TemplateContext, options: RenderOptions): Email {
  const { m } = context;
  const { locale, timeZone } = options.preferences;
  switch (content.template) {
    case "signIn":
      return {
        subject: m["kit.email.signInLink.subject"](),
        element: (
          <SignInEmail
            context={context}
            url={content.url}
            code={content.code}
            expiresInMinutes={content.expiresInMinutes}
          />
        ),
      };
    case "invitation": {
      const expiresAt = createFormatter(locale, timeZone).dateTime(content.expiresAt, {
        dateStyle: "long",
        timeStyle: "short",
      });
      if (isClientSide(content)) {
        return {
          subject: content.project
            ? m["kit.email.clientInvitation.subject"]({
                organization: content.organization,
                project: content.project,
              })
            : m["kit.email.clientInvitation.title"]({ organization: content.organization }),
          element: (
            <ClientInvitationEmail
              context={context}
              inviter={content.inviter}
              organization={content.organization}
              {...(content.project ? { project: content.project } : {})}
              url={content.url}
              expiresAt={expiresAt}
            />
          ),
        };
      }
      return {
        subject: m["kit.email.invitation.subject"]({
          inviter: content.inviter,
          organization: content.organization,
        }),
        element: (
          <InvitationEmail
            context={context}
            inviter={content.inviter}
            organization={content.organization}
            url={content.url}
            expiresAt={expiresAt}
            {...(content.role ? { role: content.role } : {})}
          />
        ),
      };
    }
    case "clientCode":
      return {
        subject: m["kit.email.clientCode.subject"]({
          organization: content.organization,
          code: content.code,
        }),
        element: (
          <ClientCodeEmail
            context={context}
            organization={content.organization}
            code={content.code}
            expiresInMinutes={content.expiresInMinutes}
          />
        ),
      };
    case "notice":
      return noticeOf(content, context, options);
  }
}

/**
 * Writes an email now, in the recipient's language and time zone (ADR 0007): the subject, an HTML body in the
 * organization's colours and the plain-text twin every mail client can show.
 */
export async function renderMail(
  content: MailContent,
  options: RenderOptions,
): Promise<RenderedMail> {
  const { locale } = options.preferences;
  const context: TemplateContext = {
    m: bindMessages(kitMessages, locale),
    brand: options.brand,
    email: options.email,
    lang: new Intl.Locale(locale).language,
    dir: textDirection(locale),
    ...(isClientSide(content) && "organization" in content
      ? { client: { organization: content.organization } }
      : {}),
  };
  const { subject, element } = emailOf(content, context, options);
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  return { subject, html, text };
}
