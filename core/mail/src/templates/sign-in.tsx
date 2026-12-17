import { Button, Section, Text } from "@react-email/components";
import { Layout, LinkFallback, styles, type TemplateContext } from "./layout.tsx";

export interface SignInProps {
  readonly url: string;
  /** The 6-digit code that signs in from another device, when the sign-in accepts one. */
  readonly code?: string | undefined;
  readonly expiresInMinutes: number;
}

/** FinConnexionEmailLien: the person's action is ink (purple is Koklo, the agent), the code sits in a grey block. */
const INK = "#16141f";
const CHIP = "#f1f0f5";

/** A code as the board shows it: two groups of three digits ("271 604"). */
export const groupedCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/** One email for both ways in: the link, and the 6-digit code for a person reading on her phone. */
export function SignInEmail({
  context,
  url,
  code,
  expiresInMinutes,
}: SignInProps & { context: TemplateContext }) {
  const { m } = context;
  const lines = m["kit.email.signInLink.intro"]().split("\n");
  return (
    <Layout context={context} preview={m["kit.email.signInLink.preview"]()}>
      <Text style={{ ...styles.text, fontSize: "17px", lineHeight: "26px" }}>
        {lines.flatMap((line, index) => (index === 0 ? [line] : [<br key={line} />, line]))}
      </Text>
      <Button
        href={url}
        style={{
          backgroundColor: INK,
          color: "#ffffff",
          borderRadius: "24px",
          padding: "14px 24px",
          fontSize: "16px",
          fontWeight: 600,
          textDecoration: "none",
          display: "inline-block",
        }}
      >
        {m["kit.email.signInLink.button"]()}
      </Button>
      <LinkFallback href={url} context={context} />
      {code ? (
        <Section
          style={{
            backgroundColor: CHIP,
            borderRadius: "16px",
            padding: "16px 20px",
            margin: "20px 0 0",
          }}
        >
          <Text style={{ ...styles.small, margin: 0 }}>
            {m["kit.email.signInLink.codeIntro"]()}
          </Text>
          <Text
            style={{
              ...styles.code,
              fontFamily: "inherit",
              fontSize: "30px",
              letterSpacing: "4px",
              margin: "2px 0 0",
            }}
          >
            {groupedCode(code)}
          </Text>
        </Section>
      ) : null}
      <Text style={styles.small}>
        {m[code ? "kit.email.signInLink.noteWithCode" : "kit.email.signInLink.note"]({
          minutes: expiresInMinutes,
        })}
      </Text>
    </Layout>
  );
}
