import { createHmac } from "node:crypto";
import { inspect } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  InvalidWebhookPayloadError,
  normalizeWebhook,
  verifyWebhookSignature,
  WebhookSecretMissingError,
} from "../src/index.ts";
import { pushPayload } from "./support/webhook-payloads.ts";

/**
 * TK-45a: neither the webhook secret, nor the expected signature, nor the body leave in a
 * return value, an error (message, stack, JSON, inspect) or a console log.
 */
const SECRET = "WEBHOOK-SECRET-SENTINEL-5c1d7e";
const body = new TextEncoder().encode('{"hello":"BODY-SENTINEL-31ab"}');
const expected = createHmac("sha256", SECRET).update(body).digest("hex");

const surfaces = (error: unknown): string[] => {
  const e = error as Error;
  return [
    e.message,
    e.stack ?? "",
    String(e),
    JSON.stringify(e),
    inspect(e, { depth: 10, showHidden: true }),
    String(e.cause ?? ""),
  ];
};
const FORBIDDEN = [SECRET, expected, expected.toUpperCase(), "BODY-SENTINEL-31ab"];

afterEach(() => vi.restoreAllMocks());

describe("TK-45a no leak of the secret or the signature", () => {
  it("no console log during a check (valid, wrong, malformed)", () => {
    const spies = (["log", "warn", "error", "info", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    for (const header of [
      `sha256=${expected}`,
      `sha256=${"0".repeat(64)}`,
      "sha1=abc",
      undefined,
    ]) {
      verifyWebhookSignature({ secret: SECRET, rawBody: body, header });
    }
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("the return value is a strict boolean, nothing else", () => {
    for (const header of [`sha256=${expected}`, `sha256=${"0".repeat(64)}`, "x", undefined, null]) {
      const result = verifyWebhookSignature({ secret: SECRET, rawBody: body, header });
      expect(typeof result).toBe("boolean");
    }
  });

  it("WebhookSecretMissingError contains neither the expected signature nor the received signature nor the body", () => {
    const received = `sha256=${createHmac("sha256", "").update(body).digest("hex")}`;
    let thrown: unknown;
    try {
      verifyWebhookSignature({ secret: "", rawBody: body, header: received });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(WebhookSecretMissingError);
    for (const surface of surfaces(thrown)) {
      expect(surface).not.toContain(received);
      expect(surface).not.toContain(received.slice(7));
      expect(surface).not.toContain("BODY-SENTINEL-31ab");
    }
  });

  it("a given secret then a rejection: no exception, so nothing to leak", () => {
    expect(() =>
      verifyWebhookSignature({ secret: SECRET, rawBody: body, header: `sha256=${"f".repeat(64)}` }),
    ).not.toThrow();
  });

  it("InvalidWebhookPayloadError contains no value of the payload (neither secret nor email)", () => {
    const payload = pushPayload({ ref: { secret: SECRET }, note: SECRET });
    let thrown: unknown;
    try {
      normalizeWebhook("push", "0f8fad5b-d9cb-469f-a165-70867728950e", payload);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(InvalidWebhookPayloadError);
    for (const surface of surfaces(thrown)) {
      for (const forbidden of FORBIDDEN) expect(surface).not.toContain(forbidden);
      expect(surface).not.toContain("alice.durand.sentinel@example.invalid");
    }
    expect((thrown as Error).cause).toBeUndefined();
  });

  it("the event name of a refusal is truncated to 64 characters", () => {
    let thrown: unknown;
    try {
      normalizeWebhook("e".repeat(5_000), "0f8fad5b-d9cb-469f-a165-70867728950e", {});
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(InvalidWebhookPayloadError);
    expect((thrown as InvalidWebhookPayloadError).event.length).toBeLessThanOrEqual(64);
    for (const surface of surfaces(thrown)) expect(surface.length).toBeLessThan(5_000);
  });
});
