import { type LlmCredential, type LlmProviderId, llmCredential } from "@koklo/domain";
import { llmCredentialAad } from "./aad.ts";
import { LlmCredentialUnavailableError } from "./errors.ts";

/** Stored encrypted value (shape of `EncryptedSecret` from `@koklo/github`, without depending on it). */
export interface StoredSecret {
  readonly ciphertext: Buffer;
  readonly nonce: Buffer;
  readonly keyVersion: number;
}

/** Key ring, structurally typed: `TokenCipher` from `@koklo/github` satisfies it. */
export interface CredentialCipher {
  decrypt(secret: StoredSecret, aad: string): string;
}

/** Encrypted row of a BYOK key, as the repository returns it to the resolver. */
export interface StoredCredential {
  readonly id: string;
  readonly secret: StoredSecret;
  readonly defaultModel: string | null;
  readonly baseUrl: string | null;
  readonly invalidatedAt: string | null;
  /** Hex of the AES-GCM nonce, new on each write of the key. */
  readonly revision: string;
}

/** Key reading port (organization as first argument): the API's repository and the worker's fill it. */
export interface CredentialLookup {
  find(organizationId: string, provider: LlmProviderId): Promise<StoredCredential | null>;
}

export interface ResolvedLlmCredential {
  /** Identifier of the key's row: target of `llmCredential.verify`'s audit. */
  readonly credentialId: string;
  readonly credential: LlmCredential;
  readonly defaultModel: string | undefined;
  /** Base address of the compatible endpoint (already saved under the anti-SSRF guard). */
  readonly baseUrl: string | undefined;
  /**
   * Revision of the stored key (hex of the AES-GCM nonce, new on each `set`): serves as compare-and-swap
   * for `invalidate` (D7, TK-54b). Unrelated to the key's value.
   */
  readonly revision: string;
}

/**
 * Returns an organization's BYOK key as an opaque `LlmCredential`, with its default
 * model. Order of refusals: `missing`, `invalidated`, `no-encryption-key`, `undecryptable`. Does
 * not touch `last_used_at` (the caller does it after a successful call, through `markUsed`).
 */
export class LlmCredentialResolver {
  constructor(
    private readonly repository: CredentialLookup,
    private readonly cipher: CredentialCipher | null,
  ) {}

  async resolve(organizationId: string, provider: LlmProviderId): Promise<ResolvedLlmCredential> {
    const stored = await this.repository.find(organizationId, provider);
    if (stored === null) throw new LlmCredentialUnavailableError("missing");
    if (stored.invalidatedAt !== null) throw new LlmCredentialUnavailableError("invalidated");
    if (this.cipher === null) throw new LlmCredentialUnavailableError("no-encryption-key");
    try {
      const secret = this.cipher.decrypt(stored.secret, llmCredentialAad(organizationId, provider));
      return {
        credentialId: stored.id,
        credential: llmCredential(secret),
        defaultModel: stored.defaultModel ?? undefined,
        baseUrl: stored.baseUrl ?? undefined,
        revision: stored.revision,
      };
    } catch {
      // Unknown version, another key or AAD, tampered ciphertext, or plaintext the domain refuses: any
      // cause is dropped, it could quote bytes of the message.
      throw new LlmCredentialUnavailableError("undecryptable");
    }
  }
}
