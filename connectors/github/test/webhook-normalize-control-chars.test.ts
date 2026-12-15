import { describe, expect, it } from "vitest";
import { InvalidWebhookPayloadError, normalizeWebhook } from "../src/index.ts";
import { DELIVERY_ID, installationPayload, pushPayload } from "./support/webhook-payloads.ts";

/** TK-45a refactor: a control character (including NUL, which jsonb refuses) makes the payload invalid. */
describe("TK-45a control characters", () => {
  it.each(["refs/heads/a\u0000b", "refs/heads/a\nb", "refs/heads/a\u007fb"])(
    "refuses the ref %j",
    (ref) => {
      expect(() => normalizeWebhook("push", DELIVERY_ID, pushPayload({ ref }))).toThrow(
        InvalidWebhookPayloadError,
      );
    },
  );

  it("refuses an account login containing a control character", () => {
    const payload = installationPayload("created") as {
      installation: { account: { login: string } };
    };
    payload.installation.account.login = "acme\u0000";
    expect(() => normalizeWebhook("installation", DELIVERY_ID, payload)).toThrow(
      InvalidWebhookPayloadError,
    );
  });
});
