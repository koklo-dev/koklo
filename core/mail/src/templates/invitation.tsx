import { Text } from "@react-email/components";
import { ActionButton, Layout, LinkFallback, styles, type TemplateContext } from "./layout.tsx";

export interface InvitationProps {
  readonly inviter: string;
  readonly organization: string;
  readonly url: string;
  /** The expiry, already written in the invitee's language and time zone. */
  readonly expiresAt: string;
}

export function InvitationEmail({
  context,
  inviter,
  organization,
  url,
  expiresAt,
}: InvitationProps & { context: TemplateContext }) {
  const { m, brand } = context;
  return (
    <Layout
      context={context}
      preview={m["kit.email.invitation.preview"]({ inviter, organization })}
    >
      <Text style={styles.title}>{m["kit.email.invitation.title"]({ organization })}</Text>
      <Text style={styles.text}>{m["kit.email.invitation.intro"]({ inviter, organization })}</Text>
      <ActionButton href={url} brand={brand}>
        {m["kit.email.invitation.button"]()}
      </ActionButton>
      <LinkFallback href={url} context={context} />
      <Text style={styles.small}>{m["kit.email.invitation.expires"]({ expiresAt })}</Text>
      <Text style={styles.small}>{m["kit.email.common.ignore"]()}</Text>
    </Layout>
  );
}
