import type { LlmCredential, LlmProvider } from "@koklo/contract";
import { type Database, llmCredentials } from "@koklo/db";
import { LLM_PROVIDER_TRAITS } from "@koklo/domain";
import type { TokenCipher } from "@koklo/github";
import { llmCredentialAad } from "@koklo/llm";
import { and, asc, eq } from "drizzle-orm";

type Row = typeof llmCredentials.$inferSelect;

export class InvalidCredentialError extends Error {}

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
 * Enregistre (ou remplace) la clé d'un fournisseur pour une organisation. La clé est chiffrée avant d'entrer en base,
 * liée à l'organisation et au fournisseur par les données associées : copiée sur une autre ligne, elle ne se déchiffre
 * pas. Seuls ses quatre derniers caractères sont gardés en clair.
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
    throw new InvalidCredentialError("Ce fournisseur demande une adresse de base.");
  }
  if (!baseUrlRequired && input.baseUrl) {
    throw new InvalidCredentialError(
      "L'adresse de base est réservée aux points d'accès compatibles.",
    );
  }
  if (input.baseUrl && !input.allowInsecureBaseUrl && !input.baseUrl.startsWith("https://")) {
    throw new InvalidCredentialError("L'adresse de base doit être en https.");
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
  if (!row) throw new Error("Clé non enregistrée");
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
