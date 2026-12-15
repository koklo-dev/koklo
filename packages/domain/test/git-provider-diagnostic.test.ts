import { describe, expect, it } from "vitest";
import {
  GIT_DENIALS,
  GitProviderError,
  GitProviderUnavailableError,
  gitDenialOf,
  InvalidUserCodeError,
  OAUTH_ERROR_CODES,
  oauthErrorCodeOf,
} from "../src/index.ts";

/** Diagnostic of a provider error: HTTP status and public OAuth code, nothing else. */
describe("oauthErrorCodeOf: allowlist of GitHub's public OAuth codes", () => {
  it.each([
    "bad_verification_code",
    "redirect_uri_mismatch",
    "incorrect_client_credentials",
    "unauthorized_client",
    "access_denied",
    "application_suspended",
    "device_flow_disabled",
    "incorrect_device_code",
    "expired_token",
    "bad_refresh_token",
  ])("%s is recognized", (code) => {
    expect(OAUTH_ERROR_CODES).toContain(code);
    expect(oauthErrorCodeOf(code)).toBe(code);
  });

  it.each([
    ["autre chaîne", "ghu_canary-secret"],
    ["casse différente", "Bad_Verification_Code"],
    ["avec espace", "bad_verification_code "],
    ["nombre", 42],
    ["objet", { error: "access_denied" }],
    ["null", null],
    ["undefined", undefined],
  ])("%s : absent", (_label, value) => {
    expect(oauthErrorCodeOf(value)).toBeUndefined();
  });
});

describe("GitProviderError : diagnostic", () => {
  it("carries status and filtered oauthError, without making them enumerable in the cause or the message", () => {
    const error = new GitProviderError("exchangeUserCode", undefined, {
      status: 200,
      oauthError: "redirect_uri_mismatch",
    });
    expect(error).toMatchObject({ status: 200, oauthError: "redirect_uri_mismatch" });
    expect(error.cause).toBeUndefined();
    expect(error.message).not.toContain("redirect_uri_mismatch");
  });

  it("filters an oauthError outside the allowlist and an invalid status", () => {
    const error = new GitProviderError("op", undefined, {
      status: 99_999,
      oauthError: "secret-canary" as never,
    });
    expect(error.oauthError).toBeUndefined();
    expect(error.status).toBeUndefined();
  });

  it("without a diagnostic: absent properties (no undefined keys in the logs)", () => {
    const error = new GitProviderError("op");
    expect(Object.keys(error)).not.toContain("status");
    expect(Object.keys(error)).not.toContain("oauthError");
  });

  it("the subclasses stay without a diagnostic by default", () => {
    expect(new GitProviderUnavailableError({ operation: "op" }).status).toBeUndefined();
    expect(new InvalidUserCodeError({ operation: "op" }).oauthError).toBeUndefined();
  });
});

describe("denial: reason of a 403 refusal, closed enumeration", () => {
  it.each(GIT_DENIALS)("%s is recognized", (denial) => {
    expect(gitDenialOf(denial)).toBe(denial);
  });

  it.each([
    ["texte libre", "Resource not accessible by integration"],
    ["jeton", "ghu_canary-secret"],
    ["nombre", 7],
    ["null", null],
    ["undefined", undefined],
  ])("%s : absent", (_label, value) => {
    expect(gitDenialOf(value)).toBeUndefined();
  });

  it("GitProviderError carries denial (not rendered in the message) and filters any value outside the list", () => {
    const error = new GitProviderError("op", undefined, { status: 403, denial: "app_blocked" });
    expect(error.denial).toBe("app_blocked");
    expect(error.message).not.toContain("app_blocked");
    const bad = new GitProviderError("op", undefined, { denial: "ghu_canary" as never });
    expect(bad.denial).toBeUndefined();
    expect(Object.keys(new GitProviderError("op"))).not.toContain("denial");
  });
});
