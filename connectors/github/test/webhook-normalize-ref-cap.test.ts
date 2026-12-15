import { describe, expect, it } from "vitest";
import { InvalidWebhookPayloadError, normalizeWebhook } from "../src/index.ts";
import { DELIVERY_ID, pushPayload } from "./support/webhook-payloads.ts";

/**
 * TK-45b (carried over from 45a): the length of `ref` is capped at 255 characters during normalization,
 * because it feeds the worker's queue key `push:<repository>:<ref>`. Beyond: invalid payload
 * (`malformed_payload`), never silently truncated.
 */
const refOf = (length: number) => `refs/heads/${"a".repeat(length - "refs/heads/".length)}`;

describe("cap on the ref length", () => {
  it("255 characters: accepted as is", () => {
    const ref = refOf(255);
    expect(ref).toHaveLength(255);
    expect(normalizeWebhook("push", DELIVERY_ID, pushPayload({ ref }))).toMatchObject({ ref });
  });

  it.each([256, 1_000, 100_000])("%d characters: refused (malformed_payload)", (length) => {
    let error: unknown;
    try {
      normalizeWebhook("push", DELIVERY_ID, pushPayload({ ref: refOf(length) }));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(InvalidWebhookPayloadError);
    expect(error).toMatchObject({ code: "invalid_payload", reason: "malformed_payload" });
    expect((error as Error).message).not.toContain("aaaa");
  });
});
