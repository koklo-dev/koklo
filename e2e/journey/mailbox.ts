import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";
import { MAIL_LOG } from "./constants.ts";

/**
 * The stub mailbox: without an SMTP server the worker prints each email in its terminal (one block per email, started
 * by the envelope), and the journey reads them from `MAIL_LOG`.
 */

/** The latest email sent to `email` that matches `subjectPart` (when given), as the worker printed it. */
export async function latestMail(email: string, matching?: RegExp): Promise<string> {
  let found: string | undefined;
  await expect
    .poll(
      () => {
        const blocks = readFileSync(MAIL_LOG, "utf8")
          .split("✉️")
          .filter((block) => block.includes(email) && (!matching || matching.test(block)));
        found = blocks.at(-1);
        return found;
      },
      {
        message: `no email for ${email}${matching ? ` matching ${matching}` : ""}`,
        timeout: 20_000,
      },
    )
    .toBeDefined();
  return found as string;
}

/** The latest sign-in link sent to `email`. */
export async function signInLinkFor(email: string): Promise<string> {
  const mail = await latestMail(email, /\/api\/auth\/magic-link\/verify\?/);
  return mail.match(/https?:\/\/\S+\/api\/auth\/magic-link\/verify\?\S+/)?.[0] as string;
}

const CODE = /(?<![\w/=%.-])(\d{3}) ?(\d{3})(?![\w/=%.-])/;

/** The six-digit code in the latest email to `email`: "123 456" in a team member's email, "123456" in a client's. */
export async function codeFor(email: string): Promise<string> {
  const mail = await latestMail(email, CODE);
  return (mail.match(CODE) ?? []).slice(1, 3).join("");
}

/** The first link of the latest email to `email` whose address matches `pattern`. */
export async function linkFor(email: string, pattern: RegExp): Promise<string> {
  const mail = await latestMail(email, pattern);
  return mail.match(new RegExp(`https?://\\S*${pattern.source}\\S*`))?.[0] as string;
}
