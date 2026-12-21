import { Text } from "@react-email/components";
import { ActionButton, Layout, LinkFallback, styles, type TemplateContext } from "./layout.tsx";

export interface InvitationProps {
  readonly inviter: string;
  readonly organization: string;
  readonly url: string;
  /** The expiry, already written in the invitee's language and time zone. */
  readonly expiresAt: string;
  /** The invited role's id (`designer`, `dev`…): the intro names it when it is known. */
  readonly role?: string;
}

/** The role ids of an organization's members, and the Kit's word for each. */
const ROLE_LABELS: Record<
  string,
  | "kit.role.owner"
  | "kit.role.admin"
  | "kit.role.developer"
  | "kit.role.designer"
  | "kit.role.client"
  | "kit.role.viewer"
> = {
  owner: "kit.role.owner",
  admin: "kit.role.admin",
  dev: "kit.role.developer",
  designer: "kit.role.designer",
  client: "kit.role.client",
  business: "kit.role.viewer",
};

export function InvitationEmail({
  context,
  inviter,
  organization,
  url,
  expiresAt,
  role,
}: InvitationProps & { context: TemplateContext }) {
  const { m, brand } = context;
  return (
    <Layout
      context={context}
      preview={m["kit.email.invitation.preview"]({ inviter, organization })}
    >
      <Text style={styles.title}>{m["kit.email.invitation.title"]({ organization })}</Text>
      <Text style={styles.text}>
        {role
          ? m["kit.email.invitation.introRole"]({
              inviter,
              organization,
              role: m[ROLE_LABELS[role] ?? "kit.role.viewer"](),
            })
          : m["kit.email.invitation.intro"]({ inviter, organization })}
      </Text>
      <ActionButton href={url} brand={brand}>
        {m["kit.email.invitation.button"]({ organization })}
      </ActionButton>
      <LinkFallback href={url} context={context} />
      <Text style={styles.small}>{m["kit.email.invitation.expires"]({ expiresAt })}</Text>
      <Text style={styles.small}>{m["kit.email.common.ignore"]()}</Text>
    </Layout>
  );
}
