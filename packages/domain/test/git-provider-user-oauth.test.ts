import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, expectTypeOf, it } from "vitest";
import type {
  GitAuth,
  GitOwner,
  GitProvider,
  GitUserCredentials,
  GitUserInstallation,
  UserOwnerRole,
} from "../src/index.ts";
import * as domain from "../src/index.ts";

/**
 * TK-48a1 AC-48-01: the port gains the `code -> user token` exchange, the reading of the
 * installations visible to the token and the URL identifier of the App (ADR 0009). Additive change.
 */
const src = (file: string) => readFileSync(resolve(import.meta.dirname, "../src", file), "utf8");

describe("TK-48 port : exchangeUserCode, listUserInstallations, appSlug", () => {
  it("exchangeUserCode({ code, redirectUri }) -> Promise<GitUserCredentials>", () => {
    expectTypeOf<Parameters<GitProvider["exchangeUserCode"]>[0]>().toEqualTypeOf<{
      code: string;
      redirectUri: string;
    }>();
    expectTypeOf<ReturnType<GitProvider["exchangeUserCode"]>>().toEqualTypeOf<
      Promise<GitUserCredentials>
    >();
  });

  it("listUserInstallations({ auth }) -> installations { externalId, ownerKind, ownerLogin }", () => {
    expectTypeOf<Parameters<GitProvider["listUserInstallations"]>[0]>().toEqualTypeOf<{
      auth: GitAuth;
    }>();
    expectTypeOf<GitUserInstallation>().toEqualTypeOf<{
      readonly externalId: string;
      readonly ownerKind: "organization" | "user";
      readonly ownerLogin: string;
    }>();
    expectTypeOf<ReturnType<GitProvider["listUserInstallations"]>>().toEqualTypeOf<
      Promise<readonly GitUserInstallation[]>
    >();
  });

  it("getUserOwnerRole({ auth, owner }) -> self | admin | member | none (B1, proof of ownership)", () => {
    expectTypeOf<Parameters<GitProvider["getUserOwnerRole"]>[0]>().toEqualTypeOf<{
      auth: GitAuth;
      owner: GitOwner;
    }>();
    expectTypeOf<UserOwnerRole>().toEqualTypeOf<"self" | "admin" | "member" | "none">();
    expectTypeOf<ReturnType<GitProvider["getUserOwnerRole"]>>().toEqualTypeOf<
      Promise<UserOwnerRole>
    >();
    expect(src("git-provider.ts")).toMatch(
      /@throws GitAuthExpiredError\s*\*\/\s*getUserOwnerRole\(/,
    );
  });

  it("appSlug() -> Promise<string>", () => {
    expectTypeOf<ReturnType<GitProvider["appSlug"]>>().toEqualTypeOf<Promise<string>>();
  });

  it("documents InvalidUserCodeError on exchangeUserCode and GitAuthExpiredError on the list", () => {
    const port = src("git-provider.ts");
    expect(port).toMatch(/@throws InvalidUserCodeError[\s\S]*?exchangeUserCode\(/);
    expect(port).toMatch(/@throws GitAuthExpiredError\s*\*\/\s*listUserInstallations\(/);
  });
});

describe("TK-48 InvalidUserCodeError", () => {
  const ErrorClass = (domain as Record<string, unknown>).InvalidUserCodeError as
    | (new (input: {
        operation: string;
      }) => domain.GitProviderError)
    | undefined;

  it("is exported by the domain", () => {
    expect(typeof ErrorClass).toBe("function");
  });

  it("extends GitProviderError, names the operation and carries no received data", () => {
    expect(typeof ErrorClass).toBe("function");
    const error = new (ErrorClass as NonNullable<typeof ErrorClass>)({
      operation: "exchangeUserCode",
    });
    expect(error).toBeInstanceOf(domain.GitProviderError);
    expect(error.name).toBe("InvalidUserCodeError");
    expect(error.operation).toBe("exchangeUserCode");
    expect(Object.keys(error).sort()).toEqual(["name", "operation"].sort());
  });
});
