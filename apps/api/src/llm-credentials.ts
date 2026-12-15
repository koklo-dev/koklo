import type { LlmCredential, LlmProvider } from "@koklo/contract";
import { type Database, llmCredentials } from "@koklo/db";
import { LLM_PROVIDER_TRAITS } from "@koklo/domain";
import type { TokenCipher } from "@koklo/github";
import { llmCredentialAad } from "@koklo/llm";
import { and, asc, eq } from "drizzle-orm";

type Row = typeof llmCredentials.$inferSelect;

/** Why a credential is refused: the Kit message key the API answers with. */
export type InvalidCredentialKey =
  | "kit.error.llmBaseUrlRequired"
  | "kit.error.llmBaseUrlNotAllowed"
  | "kit.error.llmBaseUrlNotHttps";

export class InvalidCredentialError extends Error {
  readonly key: InvalidCredentialKey;
  constructor(key: InvalidCredentialKey) {
    super(key);
    this.key = key;
  }
}

const view = (row: Row): LlmCredential => ({
  provider: row.provider as LlmProvider,
  hint: row.hint,
  defaultModel: row.defaultModel,
  baseUrl: row.baseUrl,
  invalidated: row.invalidatedAt !== null,
  updatedAt: row.updatedAt.toISOString(),
});

export async function listCredentials(db: Database, organizationId: string) {
  const rows = await db
    .select()
    .from(llmCredentials)
    .where(eq(llmCredentials.organizationId, organizationId))
    .orderBy(asc(llmCredentials.provider));
  return rows.map(view);
}

/**
 * Saves (or replaces) a provider's key for an organization. The key is encrypted before it enters the database,
 * bound to the organization and the provider by the associated data: copied to another row, it does not decrypt.
 * Only its last four characters are kept in clear.
 */
export async function setCredential(
  db: Database,
  cipher: TokenCipher,
  input: {
    organizationId: string;
    provider: LlmProvider;
    apiKey: string;
    defaultModel: string | null;
    baseUrl: string | null;
    userId: string;
    allowInsecureBaseUrl: boolean;
  },
): Promise<LlmCredential> {
  const { baseUrlRequired } = LLM_PROVIDER_TRAITS[input.provider];
  if (baseUrlRequired && !input.baseUrl) {
    throw new InvalidCredentialError("kit.error.llmBaseUrlRequired");
  }
  if (!baseUrlRequired && input.baseUrl) {
    throw new InvalidCredentialError("kit.error.llmBaseUrlNotAllowed");
  }
  if (input.baseUrl && !input.allowInsecureBaseUrl && !input.baseUrl.startsWith("https://")) {
    throw new InvalidCredentialError("kit.error.llmBaseUrlNotHttps");
  }
  const secret = cipher.encrypt(
    input.apiKey,
    llmCredentialAad(input.organizationId, input.provider),
  );
  const values = {
    ciphertext: secret.ciphertext,
    nonce: secret.nonce,
    keyVersion: secret.keyVersion,
    hint: input.apiKey.slice(-4),
    defaultModel: input.defaultModel,
    baseUrl: input.baseUrl,
    invalidatedAt: null,
    updatedAt: new Date(),
  };
  const [row] = await db
    .insert(llmCredentials)
    .values({
      organizationId: input.organizationId,
      provider: input.provider,
      createdBy: input.userId,
      ...values,
    })
    .onConflictDoUpdate({
      target: [llmCredentials.organizationId, llmCredentials.provider],
      set: values,
    })
    .returning();
  if (!row) throw new Error("Key not saved");
  return view(row);
}

export async function removeCredential(
  db: Database,
  organizationId: string,
  provider: LlmProvider,
) {
  await db
    .delete(llmCredentials)
    .where(
      and(eq(llmCredentials.organizationId, organizationId), eq(llmCredentials.provider, provider)),
    );
}
