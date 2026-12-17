import { type Executor, loadPreferences, organizations, users } from "@koklo/db";
import type { MailMessage, RequestPreferences, ResolvedPreferences } from "@koklo/kit";
import { eq } from "drizzle-orm";
import { brandOfOrganization, type MailBrand } from "./brand.ts";

/** Who an email goes to, once her address is known. */
export interface Recipient {
  readonly email: string;
  readonly userId: string | null;
}

/** The recipient was erased (KO-027) or never existed: there is nobody to write to, and retrying would not help. */
export async function recipientOf(
  db: Executor,
  to: MailMessage["to"],
): Promise<Recipient | undefined> {
  if ("userId" in to) {
    const [person] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, to.userId));
    return person ? { email: person.email, userId: to.userId } : undefined;
  }
  const email = to.email.trim().toLowerCase();
  const [person] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  return { email, userId: person?.id ?? null };
}

/**
 * The language and time zone an email is written in, in the order of ADR 0007: her saved values when the address is
 * already a person's, then the organization's defaults, then the request that caused the email, then `en` and `UTC`.
 */
export function recipientPreferences(
  db: Executor,
  recipient: Pick<Recipient, "userId">,
  organizationId: string | null | undefined,
  request: RequestPreferences | null | undefined,
): Promise<ResolvedPreferences> {
  return loadPreferences(
    db,
    { userId: recipient.userId, organizationId: organizationId ?? null },
    request ?? null,
  );
}

/** The organization's colours, when it has some. */
export async function organizationBrand(
  db: Executor,
  organizationId: string | null | undefined,
): Promise<MailBrand> {
  if (!organizationId) return brandOfOrganization(null);
  const [organization] = await db
    .select({ metadata: organizations.metadata })
    .from(organizations)
    .where(eq(organizations.id, organizationId));
  return brandOfOrganization(organization?.metadata);
}
