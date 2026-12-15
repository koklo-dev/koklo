/**
 * Conformance of `exchangeUserCode`, `listUserInstallations` and `appSlug` (TK-48a1, AC-48-01).
 * A file separate from `suite.ts` (already over 300 lines); a single test body, run
 * against the in-memory fake and against the Octokit adapter on a simulated transport (CI), then, by
 * hand, against real GitHub (the ticket's NEEDS-HUMAN, same procedure as TK-39).
 */
import {
  GitAuthExpiredError,
  type GitProvider,
  GitProviderError,
  type GitUserInstallation,
  InvalidUserCodeError,
} from "@koklo/domain";
import { describe, expect, it } from "vitest";

/** A user consent: a single-use code and the installations it makes visible. */
export type UserGrant = {
  readonly code: string;
  readonly installations: readonly GitUserInstallation[];
};

/**
 * A consent whose account has known relations: the organization `adminOrg` (active admin),
 * `memberOrg` (plain member), `pendingOrg` (pending invitation) and `strangerOrg` (no link).
 */
export type RoleGrant = {
  readonly code: string;
  readonly login: string;
  readonly adminOrg: string;
  readonly memberOrg: string;
  readonly pendingOrg: string;
  readonly strangerOrg: string;
};

export type UserOAuthContext = {
  readonly provider: GitProvider;
  readonly redirectUri: string;
  /** Makes a new consent (code never used). */
  readonly newGrant: () => Promise<UserGrant>;
  /** Makes a new consent whose roles are known (proof of ownership, B1). */
  readonly newRoleGrant: () => Promise<RoleGrant>;
  /** A code the provider does not know. */
  readonly unknownCode: string;
};

export type UserOAuthFactory = () => Promise<UserOAuthContext>;

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("la promesse s'est résolue alors qu'une erreur typée était attendue");
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

export function runUserOAuthConformance(label: string, factory: UserOAuthFactory): void {
  describe(`GitProvider exchangeUserCode / listUserInstallations / appSlug : ${label}`, () => {
    it("exchangeUserCode returns a user token: non-empty string, ISO UTC expiry", async () => {
      const ctx = await factory();
      const grant = await ctx.newGrant();
      const credentials = await ctx.provider.exchangeUserCode({
        code: grant.code,
        redirectUri: ctx.redirectUri,
      });
      expect(typeof credentials.token).toBe("string");
      expect(credentials.token.length).toBeGreaterThan(0);
      expect(credentials.expiresAt).toMatch(ISO);
      if (credentials.refreshToken !== undefined) {
        expect(credentials.refreshToken.length).toBeGreaterThan(0);
        expect(credentials.refreshExpiresAt).toMatch(ISO);
      }
    });

    it("unknown code: InvalidUserCodeError, without the code in the message", async () => {
      const ctx = await factory();
      const error = await rejection(
        ctx.provider.exchangeUserCode({ code: ctx.unknownCode, redirectUri: ctx.redirectUri }),
      );
      expect(typeof InvalidUserCodeError).toBe("function");
      expect(error).toBeInstanceOf(InvalidUserCodeError);
      expect(error).toMatchObject({ operation: "exchangeUserCode" });
      expect((error as Error).message).not.toContain(ctx.unknownCode);
    });

    it("a code is exchanged only once: the replay is refused", async () => {
      const ctx = await factory();
      const grant = await ctx.newGrant();
      const request = { code: grant.code, redirectUri: ctx.redirectUri };
      await ctx.provider.exchangeUserCode(request);
      const error = await rejection(ctx.provider.exchangeUserCode(request));
      expect(typeof InvalidUserCodeError).toBe("function");
      expect(error).toBeInstanceOf(InvalidUserCodeError);
    });

    it("listUserInstallations returns the consent's installations, shape { externalId, ownerKind, ownerLogin }", async () => {
      const ctx = await factory();
      const grant = await ctx.newGrant();
      const credentials = await ctx.provider.exchangeUserCode({
        code: grant.code,
        redirectUri: ctx.redirectUri,
      });
      const listed = await ctx.provider.listUserInstallations({
        auth: { kind: "user", ...credentials },
      });
      expect(grant.installations.length).toBeGreaterThan(0);
      expect(listed).toEqual(expect.arrayContaining([...grant.installations]));
      for (const installation of listed) {
        expect(Object.keys(installation).sort()).toEqual(["externalId", "ownerKind", "ownerLogin"]);
        expect(typeof installation.externalId).toBe("string");
        expect(["organization", "user"]).toContain(installation.ownerKind);
        expect(installation.ownerLogin.length).toBeGreaterThan(0);
      }
    });

    it("listUserInstallations with an expired or unknown token: GitAuthExpiredError (kind user)", async () => {
      const ctx = await factory();
      const error = await rejection(
        ctx.provider.listUserInstallations({
          auth: { kind: "user", token: "pas-un-jeton", expiresAt: "2020-01-01T00:00:00.000Z" },
        }),
      );
      expect(error).toBeInstanceOf(GitAuthExpiredError);
      expect(error).toMatchObject({ kind: "user" });
    });

    it("listUserInstallations with an installation token: refused (user token required)", async () => {
      const ctx = await factory();
      const error = await rejection(
        ctx.provider.listUserInstallations({
          auth: { kind: "installation", token: "iat", expiresAt: "2099-01-01T00:00:00.000Z" },
        }),
      );
      expect(error).toBeInstanceOf(GitProviderError);
      expect(error).toMatchObject({ operation: "listUserInstallations" });
    });

    describe("getUserOwnerRole (proof of ownership)", () => {
      async function roles() {
        const ctx = await factory();
        const grant = await ctx.newRoleGrant();
        const credentials = await ctx.provider.exchangeUserCode({
          code: grant.code,
          redirectUri: ctx.redirectUri,
        });
        const auth = { kind: "user", ...credentials } as const;
        const role = (kind: "organization" | "user", login: string) =>
          ctx.provider.getUserOwnerRole({ auth, owner: { kind, login } });
        return { ctx, grant, auth, role };
      }

      it("personal account: its own login -> self (case ignored)", async () => {
        const { grant, role } = await roles();
        expect(await role("user", grant.login)).toBe("self");
        expect(await role("user", grant.login.toUpperCase())).toBe("self");
      });

      it("someone else's personal account: none", async () => {
        const { role } = await roles();
        expect(await role("user", "quelqu-un-d-autre")).toBe("none");
      });

      it("organization: active admin -> admin, plain member -> member", async () => {
        const { grant, role } = await roles();
        expect(await role("organization", grant.adminOrg)).toBe("admin");
        expect(await role("organization", grant.memberOrg)).toBe("member");
      });

      it("organization: pending invitation or no link -> none", async () => {
        const { grant, role } = await roles();
        expect(await role("organization", grant.pendingOrg)).toBe("none");
        expect(await role("organization", grant.strangerOrg)).toBe("none");
      });

      it("an organization login is not a personal account (and vice versa)", async () => {
        const { grant, role } = await roles();
        expect(await role("organization", grant.login)).toBe("none");
        expect(await role("user", grant.adminOrg)).toBe("none");
      });

      it("expired or unknown token: GitAuthExpiredError (kind user)", async () => {
        const ctx = await factory();
        const error = await rejection(
          ctx.provider.getUserOwnerRole({
            auth: { kind: "user", token: "pas-un-jeton", expiresAt: "2020-01-01T00:00:00.000Z" },
            owner: { kind: "user", login: "octo" },
          }),
        );
        expect(error).toBeInstanceOf(GitAuthExpiredError);
        expect(error).toMatchObject({ kind: "user" });
      });

      it("installation token: refused (user token required)", async () => {
        const ctx = await factory();
        const error = await rejection(
          ctx.provider.getUserOwnerRole({
            auth: { kind: "installation", token: "iat", expiresAt: "2099-01-01T00:00:00.000Z" },
            owner: { kind: "user", login: "octo" },
          }),
        );
        expect(error).toBeInstanceOf(GitProviderError);
        expect(error).toMatchObject({ operation: "getUserOwnerRole" });
      });
    });

    it("appSlug returns a non-empty, stable URL identifier", async () => {
      const ctx = await factory();
      const first = await ctx.provider.appSlug();
      expect(first).toMatch(/^[A-Za-z0-9][A-Za-z0-9-]*$/);
      expect(await ctx.provider.appSlug()).toBe(first);
    });
  });
}
