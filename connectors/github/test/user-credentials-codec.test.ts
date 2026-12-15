import { describe, expect, it } from "vitest";
import {
  createTokenCipher,
  credentialsAadOf,
  openUserCredentials,
  sealUserCredentials,
  TokenDecryptionError,
} from "../src/index.ts";

/** TK-93 batch A (B302): stored form of user tokens, shared by the API and the worker. */
const cipher = createTokenCipher(Buffer.alloc(32, 3));
const CREDENTIALS = {
  token: "ghu_secret_token_value",
  refreshToken: "ghr_refresh_value",
  expiresAt: "2026-11-09T18:00:00.000Z",
  refreshExpiresAt: "2027-05-09T18:00:00.000Z",
};

describe("TK-93 user token codec", () => {
  it("round trip: what is sealed reopens identically", () => {
    const row = sealUserCredentials(cipher, "u1", "i1", CREDENTIALS);
    expect(openUserCredentials(cipher, "u1", "i1", row)).toEqual(CREDENTIALS);
  });

  it("the tokens never appear in clear in the row; the expiry dates stay readable", () => {
    const row = sealUserCredentials(cipher, "u1", "i1", CREDENTIALS);
    expect(Buffer.from(row.ciphertext).toString("utf8")).not.toContain("ghu_");
    expect(row.expiresAt.toISOString()).toBe(CREDENTIALS.expiresAt);
  });

  it("without refresh: no refresh key, null refresh expiry", () => {
    const { token, expiresAt } = CREDENTIALS;
    const row = sealUserCredentials(cipher, "u1", "i1", { token, expiresAt });
    expect(row.refreshExpiresAt).toBeNull();
    expect(openUserCredentials(cipher, "u1", "i1", row)).toEqual({ token, expiresAt });
  });

  it("bound to the user and the installation: another pair fails cleanly", () => {
    const row = sealUserCredentials(cipher, "u1", "i1", CREDENTIALS);
    expect(() => openUserCredentials(cipher, "u2", "i1", row)).toThrow(TokenDecryptionError);
    expect(() => openUserCredentials(cipher, "u1", "i2", row)).toThrow(TokenDecryptionError);
    expect(credentialsAadOf("u1", "i1")).toBe("u1:i1");
  });

  it("an authenticated but malformed plaintext is corruption, without quoting its content", () => {
    const sealed = cipher.encrypt("pas du json {", credentialsAadOf("u1", "i1"));
    const row = {
      ciphertext: new Uint8Array(sealed.ciphertext),
      nonce: new Uint8Array(sealed.nonce),
      keyVersion: sealed.keyVersion,
      expiresAt: new Date(CREDENTIALS.expiresAt),
      refreshExpiresAt: null,
    };
    const failure = (() => {
      try {
        openUserCredentials(cipher, "u1", "i1", row);
      } catch (error) {
        return error as Error;
      }
      return undefined;
    })();
    expect(failure).toBeInstanceOf(TokenDecryptionError);
    expect(failure?.message).not.toContain("pas du json");
  });
});
