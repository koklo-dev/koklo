import type { PlatformContract } from "@koklo/contract";
import type { Database } from "@koklo/db";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { readConfig } from "../src/config.ts";
import { devSignInEnabled } from "../src/dev-sign-in.ts";
import { runSeed } from "../src/seed/seed.ts";
import { freshDatabase, harness, PUBLIC_URL } from "./helpers.ts";

let db: Database;
let pool: pg.Pool;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
});

afterAll(async () => {
  await pool?.end();
});

const DATABASE_URL = "postgres://localhost/koklo";

describe("development sign-in guard (KO-016)", () => {
  it("needs the explicit flag", () => {
    expect(devSignInEnabled({})).toBe(false);
    expect(devSignInEnabled({ KOKLO_DEV_SIGN_IN: "0" })).toBe(false);
    expect(devSignInEnabled({ KOKLO_DEV_SIGN_IN: "1" })).toBe(true);
    expect(devSignInEnabled({ KOKLO_DEV_SIGN_IN: "true", APP_ENV: "development" })).toBe(true);
  });

  it("stops the API when the flag is set outside development", () => {
    for (const env of [
      { NODE_ENV: "production" },
      { APP_ENV: "production" },
      { APP_ENV: "staging" },
      { APP_ENV: "test" },
    ]) {
      expect(() => devSignInEnabled({ ...env, KOKLO_DEV_SIGN_IN: "1" })).toThrow(
        "only allowed in development",
      );
    }
    expect(() =>
      readConfig({
        DATABASE_URL,
        APP_ENV: "production",
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: "x".repeat(40),
        KOKLO_DEV_SIGN_IN: "1",
      }),
    ).toThrow("KOKLO_DEV_SIGN_IN is only allowed in development");
  });

  it("is off in a production configuration without the flag", () => {
    const config = readConfig({
      DATABASE_URL,
      APP_ENV: "production",
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "x".repeat(40),
    });
    expect(config.devSignIn).toBe(false);
    expect(config.llm).toBe("providers");
  });

  it("does not exist when the API is built without it", async () => {
    await runSeed(db, []);
    const response = await harness(db).app.fetch(
      new Request(`${PUBLIC_URL}/api/dev/sign-in/awa`, { redirect: "manual" }),
    );
    expect(response.status).toBe(404);
  });
});

describe("development sign-in as a demo person", () => {
  it("signs in as Awa without any email, then picks Atelier Lumière", async () => {
    await runSeed(db, []);
    const h = harness(db, { devSignIn: true });
    const redirect = await h.app.fetch(
      new Request(`${PUBLIC_URL}/api/dev/sign-in/awa`, { redirect: "manual" }),
    );
    expect(redirect.status).toBe(302);
    expect(h.mail).toEqual([]);
    const link = redirect.headers.get("location") as string;
    expect(link).toContain("/api/auth/magic-link/verify");

    const verified = await h.app.fetch(new Request(link, { redirect: "manual" }));
    const cookie = verified.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    expect(cookie).toContain("session_token");
    const client: ContractRouterClient<PlatformContract> = createORPCClient(
      new RPCLink({
        url: `${PUBLIC_URL}/rpc`,
        fetch: async (request) => h.app.fetch(request as Request),
        headers: { cookie },
      }),
    );
    const me = await client.me.get();
    expect(me.user.email).toBe("awa.diallo@atelier-lumiere.test");
    // Awa is also a developer in Studio Nord, as the organization pick shows (KO-102, KO-105).
    expect(me.organizations).toEqual([
      expect.objectContaining({ name: "Atelier Lumière", role: "owner" }),
      expect.objectContaining({ name: "Studio Nord", role: "dev" }),
    ]);
    // In two organizations she picks one, as the board of the organization pick shows; then her projects are there.
    expect(me.activeOrganizationId).toBeNull();
    await client.team.setActiveOrganization({ organizationId: me.organizations[0]?.id ?? "" });
    expect((await client.projects.list()).map((project) => project.name)).toEqual([
      "Portail de réservation",
      "Application fidélité",
      "Site vitrine",
    ]);
  });

  it("refuses an unknown person, and a demo person before the seed", async () => {
    const h = harness(db, { devSignIn: true });
    const before = await h.app.fetch(new Request(`${PUBLIC_URL}/api/dev/sign-in/awa`));
    expect(before.status).toBe(404);
    await runSeed(db, []);
    for (const person of ["jo", "constructor", "__proto__"]) {
      const response = await h.app.fetch(new Request(`${PUBLIC_URL}/api/dev/sign-in/${person}`));
      expect(response.status).toBe(404);
    }
  });
});
