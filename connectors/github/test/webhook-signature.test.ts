import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * TK-45a: `verifyWebhookSignature` (connectors/github/src/webhook-signature.ts, exported by index.ts).
 *   verifyWebhookSignature(input: {
 *     secret: string | null | undefined; rawBody: Uint8Array; header: string | null | undefined;
 *   }): boolean
 * `true` only if `header` == `sha256=` + hex HMAC-SHA256 (case-insensitive) of the RAW bytes;
 * otherwise `false` (without an exception, without telling the causes apart). Missing or empty secret:
 * `WebhookSecretMissingError` thrown BEFORE any computation. Comparison with `timingSafeEqual` on two
 * buffers of the same length, never called with different lengths.
 */
const crypto = vi.hoisted(() => ({
  createHmac: vi.fn(),
  timingSafeEqual: vi.fn(),
}));
vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  crypto.createHmac.mockImplementation(actual.createHmac);
  crypto.timingSafeEqual.mockImplementation(actual.timingSafeEqual);
  return { ...actual, createHmac: crypto.createHmac, timingSafeEqual: crypto.timingSafeEqual };
});

import { verifyWebhookSignature, WebhookSecretMissingError } from "../src/index.ts";

// The `sign` helper must use the real HMAC: importing it from "node:crypto" would give the spy
// above and would skew the count of the implementation's calls.
const { createHmac: realCreateHmac } =
  await vi.importActual<typeof import("node:crypto")>("node:crypto");

const SECRET = "whsec-fixture-secret-0123456789";
const utf8 = (text: string) => new TextEncoder().encode(text);
const sign = (secret: string, body: Uint8Array, algo = "sha256") =>
  `${algo}=${realCreateHmac(algo, secret).update(body).digest("hex")}`;
const verify = (header: string | null | undefined, body: Uint8Array, secret = SECRET) =>
  verifyWebhookSignature({ secret, rawBody: body, header });

const BODY = utf8('{"zen":"Keep it logically awesome.","n":1}');

beforeEach(() => {
  crypto.createHmac.mockClear();
  crypto.timingSafeEqual.mockClear();
});

describe("TK-45a signature valide", () => {
  it("accepts sha256=<lowercase hex> of the raw body", () => {
    expect(verify(sign(SECRET, BODY), BODY)).toBe(true);
  });

  it("accepts uppercase hexadecimal", () => {
    const header = `sha256=${sign(SECRET, BODY).slice(7).toUpperCase()}`;
    expect(verify(header, BODY)).toBe(true);
  });

  it("accepts a Buffer and a Uint8Array for the body", () => {
    expect(verify(sign(SECRET, BODY), Buffer.from(BODY))).toBe(true);
    expect(verify(sign(SECRET, BODY), new Uint8Array(BODY))).toBe(true);
  });

  it("accepts an empty body if the signature matches", () => {
    const empty = new Uint8Array(0);
    expect(verify(sign(SECRET, empty), empty)).toBe(true);
  });

  it("signs the exact bytes: non-canonical JSON (spaces, line breaks, unsorted keys, non-ASCII)", () => {
    const raw = utf8('{\n  "z": 1,\r\n  "a": "é — 日本語 \\u00e9",   "m": [1,\t2]\n}\n');
    expect(verify(sign(SECRET, raw), raw)).toBe(true);
    const reserialized = utf8(JSON.stringify(JSON.parse(new TextDecoder().decode(raw))));
    expect(verify(sign(SECRET, raw), reserialized)).toBe(false);
  });

  it("accepts a 4 MiB body", () => {
    const big = new Uint8Array(4 * 1024 * 1024).fill(97);
    expect(verify(sign(SECRET, big), big)).toBe(true);
  });
});

describe("TK-45a signature refused (false, never an exception)", () => {
  const goodHex = () => sign(SECRET, BODY).slice(7);
  const rejected: ReadonlyArray<readonly [string, string | null | undefined]> = [
    ["en-tête absent (undefined)", undefined],
    ["en-tête absent (null)", null],
    ["en-tête vide", ""],
    ["sans préfixe", goodHex()],
    ["préfixe sha256 sans =", `sha256${goodHex()}`],
    ["préfixe en majuscules", `SHA256=${goodHex()}`],
    ["préfixe sha256= seul", "sha256="],
    ["SHA-1 valide (X-Hub-Signature)", sign(SECRET, BODY, "sha1")],
    ["sha1= avec un HMAC SHA-256", `sha1=${goodHex()}`],
    ["hex trop court", `sha256=${goodHex().slice(0, 62)}`],
    ["hex trop long", `sha256=${goodHex()}00`],
    ["hex de 63 caractères", `sha256=${goodHex().slice(1)}`],
    ["caractères non hexadécimaux", `sha256=${"g".repeat(64)}`],
    ["un seul caractère non hexadécimal", `sha256=${goodHex().slice(0, 63)}z`],
    ["espace en tête", ` sha256=${goodHex()}`],
    ["espace en fin", `sha256=${goodHex()} `],
    ["saut de ligne en fin", `sha256=${goodHex()}\n`],
    ["deux signatures concaténées", `sha256=${goodHex()}, sha256=${goodHex()}`],
    ["octet NUL", `sha256=${goodHex().slice(0, 63)}\0`],
    ["signature d'un autre secret", sign("another-secret", BODY)],
    ["signature de zéros", `sha256=${"0".repeat(64)}`],
    ["hex multi-octets de même longueur", `sha256=${"é".repeat(64)}`],
  ];

  it.each(rejected)("%s", (_label, header) => {
    expect(verify(header, BODY)).toBe(false);
  });

  it("body changed by a single byte after signing", () => {
    const header = sign(SECRET, BODY);
    for (const index of [0, 10, BODY.length - 1]) {
      const tampered = new Uint8Array(BODY);
      tampered[index] = (tampered[index] as number) ^ 0x01;
      expect(verify(header, tampered), `octet ${index}`).toBe(false);
    }
    expect(verify(header, new Uint8Array([...BODY, 0x0a]))).toBe(false);
    expect(verify(header, BODY.subarray(0, BODY.length - 1))).toBe(false);
  });

  it("secret different by a single character", () => {
    expect(verify(sign(SECRET, BODY), BODY, `${SECRET}x`)).toBe(false);
    expect(verify(sign(SECRET, BODY), BODY, SECRET.slice(0, -1))).toBe(false);
  });

  it("the body of another delivery with the original signature", () => {
    expect(verify(sign(SECRET, BODY), utf8('{"zen":"other"}'))).toBe(false);
  });
});

describe("TK-45a missing or empty secret: typed error, no computation", () => {
  it.each([
    ["chaîne vide", ""],
    ["undefined", undefined],
    ["null", null],
  ] as const)("%s", (_label, secret) => {
    // A "valid signature" computed with an empty key must NEVER be accepted.
    const forged = sign("", BODY);
    crypto.createHmac.mockClear();
    expect(typeof WebhookSecretMissingError).toBe("function");
    expect(() => verifyWebhookSignature({ secret, rawBody: BODY, header: forged })).toThrow(
      WebhookSecretMissingError,
    );
    expect(crypto.createHmac).not.toHaveBeenCalled();
    expect(crypto.timingSafeEqual).not.toHaveBeenCalled();
  });

  it("the error is typed, names the variable and contains neither signature nor body", () => {
    const forged = sign("", BODY);
    let thrown: unknown;
    try {
      verifyWebhookSignature({ secret: "", rawBody: BODY, header: forged });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(WebhookSecretMissingError);
    const error = thrown as Error;
    expect(error.name).toBe("WebhookSecretMissingError");
    expect(error.message).toContain("GITHUB_WEBHOOK_SECRET");
    expect(error.message).not.toContain(forged);
    expect(error.message).not.toContain(forged.slice(7));
    expect(error.message).not.toContain("zen");
  });

  it("the secret is checked before the header: missing header + empty secret throws too", () => {
    expect(typeof WebhookSecretMissingError).toBe("function");
    expect(() => verifyWebhookSignature({ secret: "", rawBody: BODY, header: undefined })).toThrow(
      WebhookSecretMissingError,
    );
  });
});

describe("TK-45a constant-time comparison", () => {
  it("goes through timingSafeEqual on two 32-byte buffers (valid and wrong signature)", () => {
    verify(sign(SECRET, BODY), BODY);
    verify(sign("autre", BODY), BODY);

    expect(crypto.timingSafeEqual).toHaveBeenCalledTimes(2);
    for (const [a, b] of crypto.timingSafeEqual.mock.calls as Array<[Uint8Array, Uint8Array]>) {
      expect(a.byteLength).toBe(32);
      expect(b.byteLength).toBe(32);
    }
  });

  it("never calls timingSafeEqual with different lengths (and does not throw)", () => {
    const headers = [
      "sha256=",
      "sha256=abcd",
      `sha256=${"a".repeat(65)}`,
      "sha1=abcdef",
      "",
      undefined,
    ];
    for (const header of headers) expect(verify(header, BODY)).toBe(false);

    for (const [a, b] of crypto.timingSafeEqual.mock.calls as Array<[Uint8Array, Uint8Array]>) {
      expect(a.byteLength).toBe(b.byteLength);
    }
  });

  it("does not rely on string equality for a well-formed but wrong signature", () => {
    expect(verify(`sha256=${"0".repeat(64)}`, BODY)).toBe(false);
    expect(crypto.timingSafeEqual).toHaveBeenCalledTimes(1);
  });

  it("computes an HMAC-SHA256 with the secret and the raw received bytes", () => {
    verify(sign(SECRET, BODY), BODY);
    const algos = crypto.createHmac.mock.calls.map((call) => call[0]);
    expect(algos).toEqual(["sha256"]);
  });

  it("does not accept SHA-1: no sha1 HMAC is computed", () => {
    crypto.createHmac.mockClear();
    verify(sign(SECRET, BODY, "sha1"), BODY);
    expect(
      crypto.createHmac.mock.calls.map((call) => call[0]).filter((a) => a !== "sha256"),
    ).toEqual([]);
  });
});
