import { Text } from "@react-email/components";
import { ActionButton, Layout, LinkFallback, styles, type TemplateContext } from "./layout.tsx";

export interface SignInProps {
  readonly url: string;
  /** The 6-digit code that signs in from another device, when the sign-in accepts one. */
  readonly code?: string | undefined;
  readonly expiresInMinutes: number;
}

/** One email for both ways in: the link, and the 6-digit code for a person reading on her phone. */
export function SignInEmail({
  context,
  url,
  code,
  expiresInMinutes,
}: SignInProps & { context: TemplateContext }) {
  const { m, brand } = context;
  return (
    <Layout context={context} preview={m["kit.email.signInLink.preview"]()}>
      <Text style={styles.title}>{m["kit.email.signInLink.title"]()}</Text>
      <Text style={styles.text}>
        {m["kit.email.signInLink.intro"]({ minutes: expiresInMinutes })}
      </Text>
      <ActionButton href={url} brand={brand}>
        {m["kit.email.signInLink.button"]()}
      </ActionButton>
      <LinkFallback href={url} context={context} />
      {code ? (
        <>
          <Text style={styles.textSpaced}>{m["kit.email.signInLink.codeIntro"]()}</Text>
          <Text style={styles.code}>{code}</Text>
          <Text style={styles.small}>
            {m["kit.email.signInLink.codeNote"]({ minutes: expiresInMinutes })}
          </Text>
        </>
      ) : null}
      <Text style={styles.small}>{m["kit.email.common.ignore"]()}</Text>
    </Layout>
  );
}
