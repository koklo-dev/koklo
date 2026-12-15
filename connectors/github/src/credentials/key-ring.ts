import { createTokenCipher, type TokenCipher, TokenDecryptionError } from "./token-cipher.ts";

/** A master key and its version (stored in `key_version`). */
export interface VersionedKey {
  readonly version: number;
  readonly key: Buffer;
}

export interface KeyRingSettings {
  readonly current: VersionedKey;
  readonly previous: readonly VersionedKey[];
}

/** Inconsistent key ring configuration; the message never quotes a key. */
export class KeyRingConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KeyRingConfigError";
  }
}

function assertVersions(settings: KeyRingSettings): void {
  const { current, previous } = settings;
  const seen = new Set<number>();
  for (const { version } of [current, ...previous]) {
    if (!Number.isInteger(version) || version < 1) {
      throw new KeyRingConfigError("Invalid key version: integer >= 1 expected");
    }
    if (seen.has(version)) throw new KeyRingConfigError("Duplicate key version in the key ring");
    seen.add(version);
  }
  if (previous.some((entry) => entry.version > current.version)) {
    throw new KeyRingConfigError("The current version must exceed every previous version");
  }
}

/**
 * Versioned key ring: always encrypts with the current key, decrypts with the key of the version
 * carried by the ciphertext. Unknown version: `TokenDecryptionError`, never a fallback to another
 * key. No error quotes a key.
 */
export function createKeyRing(settings: KeyRingSettings): TokenCipher {
  assertVersions(settings);
  const { current, previous } = settings;
  const ciphers = new Map<number, TokenCipher>();
  for (const { version, key } of [current, ...previous]) {
    ciphers.set(version, createTokenCipher(key, { keyVersion: version }));
  }
  const currentCipher = ciphers.get(current.version) as TokenCipher;
  return {
    keyVersion: current.version,
    encrypt: (plaintext, aad) => currentCipher.encrypt(plaintext, aad),
    decrypt(secret, aad) {
      const cipher = ciphers.get(secret.keyVersion);
      if (cipher === undefined) throw new TokenDecryptionError();
      return cipher.decrypt(secret, aad);
    },
  };
}

/**
 * Key ring of the configuration, or `null` without an encryption key. A configuration built by
 * hand (tests) may carry only `encryptionKey`: version 1, without a previous key.
 */
export function keyRingOf(config: {
  readonly encryptionKey?: Buffer;
  readonly encryptionKeyring?: KeyRingSettings;
}): TokenCipher | null {
  const { encryptionKey, encryptionKeyring } = config;
  if (encryptionKeyring !== undefined) return createKeyRing(encryptionKeyring);
  if (encryptionKey === undefined) return null;
  return createKeyRing({ current: { version: 1, key: encryptionKey }, previous: [] });
}
