import type { GitUserCredentials } from "@koklo/domain";
import { type EncryptedSecret, type TokenCipher, TokenDecryptionError } from "./token-cipher.ts";

/**
 * Stored form of the provider's user tokens (ADR 0009): only the secret part is
 * encrypted, the expiry dates stay readable in the database. Shared by the API (which writes them) and the worker
 * (which reads them to create a repository on a personal account). Pure: no database, no log.
 */
type SecretPart = { token: string; refreshToken?: string };

/** The associated data bind the ciphertext to its user and its installation. */
export const credentialsAadOf = (userId: string, installationId: string): string =>
  `${userId}:${installationId}`;

/** The plaintext passed GCM authentication: if it does not have the written shape, it is corruption. No quote of the content. */
function parseSecretPart(plaintext: string): SecretPart {
  try {
    const part = JSON.parse(plaintext) as Partial<SecretPart> | null;
    if (typeof part?.token === "string") return part as SecretPart;
  } catch {
    // SyntaxError dropped: its message quotes the start of the plaintext.
  }
  throw new TokenDecryptionError();
}

/** `provider_user_credentials` row as read from the database. */
export interface StoredCredentialRow {
  ciphertext: Uint8Array<ArrayBuffer>;
  nonce: Uint8Array<ArrayBuffer>;
  keyVersion: number;
  expiresAt: Date;
  refreshExpiresAt: Date | null;
}

/** Decrypts a row; an unreadable record throws `TokenDecryptionError` (never "absent"). */
export function openUserCredentials(
  cipher: TokenCipher,
  userId: string,
  installationId: string,
  row: StoredCredentialRow,
): GitUserCredentials {
  const secret: EncryptedSecret = {
    ciphertext: Buffer.from(row.ciphertext),
    nonce: Buffer.from(row.nonce),
    keyVersion: row.keyVersion,
  };
  const { token, refreshToken } = parseSecretPart(
    cipher.decrypt(secret, credentialsAadOf(userId, installationId)),
  );
  return {
    token,
    expiresAt: row.expiresAt.toISOString(),
    ...(refreshToken === undefined ? {} : { refreshToken }),
    ...(row.refreshExpiresAt === null
      ? {}
      : { refreshExpiresAt: row.refreshExpiresAt.toISOString() }),
  };
}

/** Columns to write for credentials: ciphertext, nonce, key version and expiry dates. */
export function sealUserCredentials(
  cipher: TokenCipher,
  userId: string,
  installationId: string,
  credentials: GitUserCredentials,
): StoredCredentialRow {
  const part: SecretPart = {
    token: credentials.token,
    ...(credentials.refreshToken === undefined ? {} : { refreshToken: credentials.refreshToken }),
  };
  const sealed = cipher.encrypt(JSON.stringify(part), credentialsAadOf(userId, installationId));
  return {
    ciphertext: new Uint8Array(sealed.ciphertext),
    nonce: new Uint8Array(sealed.nonce),
    keyVersion: sealed.keyVersion,
    expiresAt: new Date(credentials.expiresAt),
    refreshExpiresAt:
      credentials.refreshExpiresAt === undefined ? null : new Date(credentials.refreshExpiresAt),
  };
}
