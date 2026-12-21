import { Text } from "@react-email/components";
import { ActionButton, Layout, LinkFallback, styles, type TemplateContext } from "./layout.tsx";

export interface ClientInvitationProps {
  readonly inviter: string;
  readonly organization: string;
  /** The project she is invited to follow; absent on an invitation written before it was kept. */
  readonly project?: string;
  readonly url: string;
  /** The expiry, already written in her language and time zone. */
  readonly expiresAt: string;
}

/**
 * A client's invitation (KO-305, `FinMarieEmail`): from the agency, about her project, with no mention of the team's
 * tools and no technical footer. The button opens her page, where she asks for her code: the email holds none.
 */
export function ClientInvitationEmail({
  context,
  inviter,
  organization,
  project,
  url,
  expiresAt,
}: ClientInvitationProps & { context: TemplateContext }) {
  const { m, brand } = context;
  return (
    <Layout
      context={context}
      preview={m["kit.email.clientInvitation.preview"]({
        inviter,
        project: project ?? organization,
      })}
    >
      <Text style={styles.title}>{m["kit.email.clientInvitation.title"]({ organization })}</Text>
      <Text style={styles.text}>
        {project
          ? m["kit.email.clientInvitation.intro"]({ inviter, project })
          : m["kit.email.clientInvitation.introNoProject"]({ inviter, organization })}
      </Text>
      <ActionButton href={url} brand={brand}>
        {m["kit.email.clientInvitation.button"]()}
      </ActionButton>
      <LinkFallback href={url} context={context} />
      <Text style={styles.small}>{m["kit.email.clientInvitation.note"]()}</Text>
      <Text style={styles.small}>{m["kit.email.invitation.expires"]({ expiresAt })}</Text>
      <Text style={styles.small}>{m["kit.email.common.ignore"]()}</Text>
    </Layout>
  );
}
