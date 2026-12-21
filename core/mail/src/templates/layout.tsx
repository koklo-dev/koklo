import type { BoundMessages } from "@koklo/kit";
import {
  Body,
  Button,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { ReactNode } from "react";
import type { MailBrand } from "../brand.ts";
import type { kitMessages } from "../catalog.ts";

/** The Kit's catalog, bound to the recipient's language: every sentence of an email comes from it. */
export type EmailMessages = BoundMessages<typeof kitMessages>;

/** What every template receives besides its own data. */
export interface TemplateContext {
  readonly m: EmailMessages;
  readonly brand: MailBrand;
  /** The language part of the recipient's locale and its writing direction. */
  readonly lang: string;
  readonly dir: "ltr" | "rtl";
  /** The address the email is sent to, in the footer. */
  readonly email: string;
  /**
   * Set for a client's emails (KO-305): they are the agency's, not Koklo's. The agency's name is on top, and there is no
   * technical footer ("sent by Koklo to …").
   */
  readonly client?: { readonly organization: string };
}

const NIGHT = "#16112b";
const LAVENDER = "#f4f1fb";
// Night at 70 % on white and on lavender stays above 4.5:1 (WCAG 2.2 AA).
const MUTED = "#4d4863";
const FONT = "'Instrument Sans', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export const styles = {
  body: {
    backgroundColor: LAVENDER,
    margin: 0,
    padding: "24px 12px",
    fontFamily: FONT,
    color: NIGHT,
  },
  container: { maxWidth: "480px", margin: "0 auto" },
  brandName: {
    fontSize: "18px",
    fontWeight: 700,
    letterSpacing: "0.2px",
    margin: "0 0 12px",
    color: NIGHT,
  },
  card: { backgroundColor: "#ffffff", borderRadius: "12px", padding: "28px 24px" },
  title: {
    fontSize: "22px",
    lineHeight: "28px",
    fontWeight: 700,
    margin: "0 0 16px",
    color: NIGHT,
  },
  text: { fontSize: "16px", lineHeight: "24px", margin: "0 0 16px", color: NIGHT },
  textSpaced: { fontSize: "16px", lineHeight: "24px", margin: "24px 0 16px", color: NIGHT },
  small: { fontSize: "14px", lineHeight: "20px", margin: "16px 0 0", color: MUTED },
  fallbackLink: { fontSize: "14px", lineHeight: "20px", wordBreak: "break-all" as const },
  code: {
    fontFamily: "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
    fontSize: "32px",
    lineHeight: "40px",
    fontWeight: 700,
    letterSpacing: "8px",
    margin: "0 0 8px",
    color: NIGHT,
  },
  footer: {
    fontSize: "13px",
    lineHeight: "18px",
    margin: "16px 0 0",
    textAlign: "center" as const,
    color: MUTED,
  },
} as const;

/** The call to action, in the organization's accent. */
export function ActionButton({
  href,
  brand,
  children,
}: {
  href: string;
  brand: MailBrand;
  children: ReactNode;
}) {
  return (
    <Button
      href={href}
      style={{
        backgroundColor: brand.color,
        color: brand.onColor,
        borderRadius: "8px",
        padding: "12px 20px",
        fontSize: "16px",
        fontWeight: 600,
        textDecoration: "none",
        display: "inline-block",
      }}
    >
      {children}
    </Button>
  );
}

/** The link as text, for the person whose mail client does not show buttons. */
export function LinkFallback({ href, context }: { href: string; context: TemplateContext }) {
  return (
    <>
      <Text style={styles.small}>{context.m["kit.email.common.linkFallback"]()}</Text>
      <Link href={href} style={{ ...styles.fallbackLink, color: context.brand.color }}>
        {href}
      </Link>
    </>
  );
}

/** The frame of every email: the accent rule, the card, the footer. `lang` and `dir` follow the recipient. */
export function Layout({
  context,
  preview,
  children,
}: {
  context: TemplateContext;
  preview: string;
  children: ReactNode;
}) {
  const { brand, lang, dir, m, email, client } = context;
  return (
    <Html lang={lang} dir={dir}>
      <Head>
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
      </Head>
      <Preview>{preview}</Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Text style={styles.brandName}>{client ? client.organization : "Koklo"}</Text>
          <Section
            style={{ backgroundColor: brand.color, height: "4px", borderRadius: "12px 12px 0 0" }}
          />
          <Section style={{ ...styles.card, borderRadius: "0 0 12px 12px" }}>{children}</Section>
          {client ? null : (
            <Text style={styles.footer}>{m["kit.email.common.footer"]({ email })}</Text>
          )}
        </Container>
      </Body>
    </Html>
  );
}
