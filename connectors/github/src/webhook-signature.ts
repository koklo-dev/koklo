import { createHmac, timingSafeEqual } from "node:crypto";

/** The signing secret is not configured: no delivery can be authenticated. */
export class WebhookSecretMissingError extends Error {
  constructor() {
    super("GITHUB_WEBHOOK_SECRET is not configured: webhook signatures cannot be verified");
    this.name = "WebhookSecretMissingError";
  }
}

const SIGNATURE_PATTERN = /^sha256=([0-9a-fA-F]{64})$/;

export type VerifyWebhookSignatureInput = {
  readonly secret: string | null | undefined;
  readonly rawBody: Uint8Array;
  readonly header: string | null | undefined;
};

/**
 * Checks `X-Hub-Signature-256`: HMAC-SHA256 of the raw received bytes, compared in constant time
 * (two 32-byte buffers). Only SHA-256 is accepted. A missing secret throws
 * `WebhookSecretMissingError` before any computation; a missing, malformed or wrong signature
 * returns `false`. Nothing is logged.
 */
export function verifyWebhookSignature(input: VerifyWebhookSignatureInput): boolean {
  const { secret, rawBody, header } = input;
  if (secret === undefined || secret === null || secret === "") {
    throw new WebhookSecretMissingError();
  }
  const match = typeof header === "string" ? SIGNATURE_PATTERN.exec(header) : null;
  if (match === null) return false;
  const received = Buffer.from(match[1] as string, "hex");
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  return timingSafeEqual(received, expected);
}
