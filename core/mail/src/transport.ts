import { createTransport } from "nodemailer";

/** An email ready to leave: already rendered, in the recipient's language. */
export interface OutgoingMail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html?: string;
}

/** Where emails leave from: an SMTP server in production, Mailpit in development. */
export interface MailTransport {
  /** `false`: no email sending is configured (the sign-in link is not offered). */
  readonly enabled: boolean;
  send(mail: OutgoingMail): Promise<void>;
}

export interface SmtpSettings {
  /** `smtp://user:password@host:587` (STARTTLS) or `smtps://…` (TLS). */
  readonly url: string;
  /** The sender, `Koklo <no-reply@example.com>`. */
  readonly from: string;
}

/** The SMTP adapter (nodemailer). A server that does not answer fails the send within seconds, so pg-boss retries. */
export function smtpTransport({ url, from }: SmtpSettings): MailTransport {
  const transporter = createTransport(
    { url, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 },
    { from },
  );
  return {
    enabled: true,
    send: async ({ to, subject, text, html }) => {
      await transporter.sendMail({ to, subject, text, ...(html ? { html } : {}) });
    },
  };
}

/** Development without an SMTP server: the email is printed in the terminal. */
export function consoleTransport(print: (line: string) => void = console.log): MailTransport {
  return {
    enabled: true,
    send: async ({ to, subject, text }) => {
      print(`\n✉️  ${to} — ${subject}\n${text}\n`);
    },
  };
}

export const disabledTransport: MailTransport = {
  enabled: false,
  send: async () => {
    throw new Error("No email sending configured (KOKLO_SMTP_URL).");
  },
};

const blank = (value: string | undefined) =>
  value === undefined || value.trim() === "" ? undefined : value.trim();

/**
 * `KOKLO_SMTP_URL` and `KOKLO_MAIL_FROM` choose the SMTP server and the sender. Without a server, development prints
 * emails in the terminal and a deployed instance sends none. A deployed instance must also name its sender.
 */
export function mailTransportFromEnv(env: NodeJS.ProcessEnv = process.env): MailTransport {
  const url = blank(env.KOKLO_SMTP_URL);
  const development = (env.APP_ENV ?? "development") === "development";
  if (!url) return development ? consoleTransport() : disabledTransport;
  const from =
    blank(env.KOKLO_MAIL_FROM) ?? (development ? "Koklo <no-reply@koklo.localhost>" : undefined);
  if (!from) {
    throw new Error(
      "Invalid configuration (KOKLO_MAIL_FROM: the sender, needed with KOKLO_SMTP_URL)",
    );
  }
  return smtpTransport({ url, from });
}
