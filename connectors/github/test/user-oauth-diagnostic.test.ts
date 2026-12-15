import { inspect } from "node:util";
import {
  GitAuthExpiredError,
  GitProviderError,
  GitProviderUnavailableError,
  InvalidUserCodeError,
} from "@koklo/domain";
import { describe, expect, it } from "vitest";
import { caught, createMockGitHub, providerOn, SENTINEL, userAuth } from "./support/mock-github.ts";

/** Diagnostic fix: the adapter's errors carry the HTTP status and a public OAuth code. */
const TOKEN_URL = "POST /login/oauth/access_token";
const REDIRECT = "https://app.koklo.test/api/github/callback";
const exchange = (provider: ReturnType<typeof providerOn>) =>
  provider.exchangeUserCode({ code: `${SENTINEL}-code`, redirectUri: REDIRECT });

describe("exchangeUserCode: diagnosis of GitHub's HTTP 200 refusals", () => {
  it.each([
    "incorrect_client_credentials",
    "redirect_uri_mismatch",
    "unauthorized_client",
    "access_denied",
    "application_suspended",
    "bad_refresh_token",
  ])("%s: GitProviderError with status 200 and oauthError", async (code) => {
    const mock = createMockGitHub({
      [TOKEN_URL]: { body: { error: code, error_description: `${SENTINEL}-desc` } },
    });
    const error = await caught(exchange(providerOn(mock)));
    expect(error).toBeInstanceOf(GitProviderError);
    expect(error).not.toBeInstanceOf(InvalidUserCodeError);
    expect(error).toMatchObject({ operation: "exchangeUserCode", status: 200, oauthError: code });
  });

  it("bad_verification_code: InvalidUserCodeError that also carries the diagnostic", async () => {
    const mock = createMockGitHub({ [TOKEN_URL]: { body: { error: "bad_verification_code" } } });
    const error = await caught(exchange(providerOn(mock)));
    expect(error).toBeInstanceOf(InvalidUserCodeError);
    expect(error).toMatchObject({ status: 200, oauthError: "bad_verification_code" });
  });

  it("unknown error code or body without a token: status 200 but no oauthError", async () => {
    for (const body of [{ error: `${SENTINEL}-inconnu` }, {}, { error: 42 }]) {
      const mock = createMockGitHub({ [TOKEN_URL]: { body } });
      const error = await caught(exchange(providerOn(mock)));
      expect(error).toMatchObject({ status: 200 });
      expect(error).not.toHaveProperty("oauthError");
    }
  });

  it("HTTP 4xx refusal with an OAuth code in the body: status and oauthError kept", async () => {
    const mock = createMockGitHub({
      [TOKEN_URL]: { status: 400, body: { error: "redirect_uri_mismatch" } },
    });
    const error = await caught(exchange(providerOn(mock)));
    expect(error).toMatchObject({ status: 400, oauthError: "redirect_uri_mismatch" });
  });

  it("5xx: GitProviderUnavailableError with status", async () => {
    const mock = createMockGitHub({ [TOKEN_URL]: { status: 502, body: {} } });
    const error = await caught(exchange(providerOn(mock)));
    expect(error).toBeInstanceOf(GitProviderUnavailableError);
    expect(error).toMatchObject({ status: 502 });
    expect(error).not.toHaveProperty("oauthError");
  });

  it("neither the body, nor the cause, nor the code, nor the secret are kept", async () => {
    const mock = createMockGitHub({
      [TOKEN_URL]: {
        status: 400,
        body: { error: "access_denied", error_description: `${SENTINEL}-desc`, message: SENTINEL },
      },
    });
    const error = await caught(exchange(providerOn(mock, { clientSecret: `${SENTINEL}-secret` })));
    expect(error.cause).toBeUndefined();
    const seen = [
      error.message,
      error.stack ?? "",
      JSON.stringify(error),
      inspect(error, { depth: 6 }),
    ];
    expect(seen.join("\n")).not.toContain(SENTINEL);
  });
});

describe("other calls: HTTP status carried by the typed error", () => {
  it("listUserInstallations 401: GitAuthExpiredError with status 401", async () => {
    const mock = createMockGitHub({
      "GET /user/installations": { status: 401, body: { message: "Bad credentials" } },
    });
    const error = await caught(providerOn(mock).listUserInstallations({ auth: userAuth() }));
    expect(error).toBeInstanceOf(GitAuthExpiredError);
    expect(error).toMatchObject({ status: 401 });
  });

  it("getUserOwnerRole 403 : status 403", async () => {
    const mock = createMockGitHub({
      "GET /user": { body: { login: "octo", type: "User" } },
      "GET /orgs/acme/memberships/octo": { status: 403, body: { message: "Forbidden" } },
    });
    const error = await caught(
      providerOn(mock).getUserOwnerRole({
        auth: userAuth(),
        owner: { kind: "organization", login: "acme" },
      }),
    );
    expect(error).toMatchObject({ operation: "getUserOwnerRole", status: 403 });
  });
});
