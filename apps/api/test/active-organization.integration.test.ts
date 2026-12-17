import type { PlatformContract } from "@koklo/contract";
import { type Database, sessions } from "@koklo/db";
import type { MailJobData } from "@koklo/mail";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { operationDoorsOf } from "../src/app.ts";
import type { ApiDeps } from "../src/deps.ts";
import { freshDatabase, type Harness, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * Picking the organization to work in (KO-102, `team.setActiveOrganization`): a person in two organizations picks one
 * after each sign-in and it is remembered; a person in one lands straight on it. Real sessions (Better Auth), the
 * way the screen's calls arrive.
 */

let db: Database;
let pool: pg.Pool;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
});

afterAll(async () => {
  await pool?.end();
});

/** Awa is in Atelier Lumière (Owner) and Studio Nord (Developer); Léa only in Studio Nord; Marie is a Client there. */
async function world() {
  await seedMember(db, { id: "awa", name: "Awa Diallo" }, { id: "lumiere", role: "owner" });
  await seedMember(db, { id: "awa", name: "Awa Diallo" }, { id: "nord", role: "dev" });
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "nord", role: "designer" });
  await seedMember(db, { id: "marie", name: "Marie" }, { id: "nord", role: "client" });
  return harness(db);
}

/** Signs in by email link, as a person does, and returns the screen's client for her session. */
async function signIn(h: Harness, id: string) {
  const asked = await h.app.fetch(
    new Request(`${PUBLIC_URL}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: PUBLIC_URL },
      body: JSON.stringify({ email: `${id}@example.com`, callbackURL: "/" }),
    }),
  );
  expect(asked.status).toBe(200);
  const job = h.queuedMail.at(-1) as MailJobData;
  const url = (job.content as { url: string }).url;
  const verified = await h.app.fetch(new Request(url, { redirect: "manual" }));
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
  return client;
}

describe("after a sign-in", () => {
  it("asks a person in two organizations to pick one, and remembers it", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    const before = await awa.me.get();
    expect(before.activeOrganizationId).toBeNull();
    expect(before.organizations).toEqual([
      expect.objectContaining({ id: "lumiere", role: "owner", projectCount: 0 }),
      expect.objectContaining({ id: "nord", role: "dev", projectCount: 0 }),
    ]);

    expect(await awa.team.setActiveOrganization({ organizationId: "nord" })).toEqual({
      activeOrganizationId: "nord",
    });
    expect((await awa.me.get()).activeOrganizationId).toBe("nord");
    // Picked once: the next calls, and the next page loads, stay there.
    expect((await awa.me.get()).activeOrganizationId).toBe("nord");

    await awa.team.setActiveOrganization({ organizationId: "lumiere" });
    expect((await awa.me.get()).activeOrganizationId).toBe("lumiere");
  });

  it("asks again at the next sign-in, on a new session", async () => {
    const h = await world();
    const first = await signIn(h, "awa");
    await first.team.setActiveOrganization({ organizationId: "nord" });
    const second = await signIn(h, "awa");
    expect((await second.me.get()).activeOrganizationId).toBeNull();
  });

  it("lands a person in a single organization straight on it", async () => {
    const h = await world();
    const lea = await signIn(h, "lea");
    expect((await lea.me.get()).activeOrganizationId).toBe("nord");
  });

  it("serves the other operations only once an organization is picked", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    await expect(awa.projects.list()).rejects.toMatchObject({
      data: { key: "kit.error.noOrganization" },
    });
    await awa.team.setActiveOrganization({ organizationId: "lumiere" });
    expect(await awa.projects.list()).toEqual([]);
  });
});

describe("team.setActiveOrganization", () => {
  it("refuses an organization the person does not belong to, as if it did not exist", async () => {
    const h = await world();
    const lea = await signIn(h, "lea");
    const refused = await lea.team.setActiveOrganization({ organizationId: "lumiere" }).then(
      () => null,
      (error: { code: string; data: { key: string } }) => error,
    );
    const unknown = await lea.team.setActiveOrganization({ organizationId: "nowhere" }).then(
      () => null,
      (error: { code: string; data: { key: string } }) => error,
    );
    expect(refused).toMatchObject({ code: "NOT_FOUND" });
    expect(unknown).toMatchObject({ code: "NOT_FOUND" });
    expect(refused?.data.key).toBe(unknown?.data.key);
    expect((await lea.me.get()).activeOrganizationId).toBe("nord");
  });

  it("is held by every role: a Client picks too", async () => {
    const h = await world();
    await seedMember(db, { id: "marie", name: "Marie" }, { id: "lumiere", role: "client" });
    const marie = await signIn(h, "marie");
    expect(await marie.team.setActiveOrganization({ organizationId: "lumiere" })).toEqual({
      activeOrganizationId: "lumiere",
    });
  });

  it("only changes the person's own sessions", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    const lea = await signIn(h, "lea");
    await awa.team.setActiveOrganization({ organizationId: "nord" });
    const rows = await db.select().from(sessions).where(eq(sessions.userId, "lea"));
    expect(rows.map((row) => row.activeOrganizationId)).toEqual([null]);
    expect((await lea.me.get()).activeOrganizationId).toBe("nord");
  });

  it("is on the three doors: screen, MCP tool and agent tool", async () => {
    const h = await world();
    const awa = await signIn(h, "awa");
    const doors = operationDoorsOf({ db } as ApiDeps, {
      authHandler: async () => new Response(null, { status: 204 }),
      authSecret: "unused",
      publicUrl: PUBLIC_URL,
      loginMethods: { github: false, magicLink: false },
    });
    expect(doors.registry.get("team.setActiveOrganization")).toMatchObject({
      route: "/rpc/team/setActiveOrganization",
      tool: "team_setActiveOrganization",
      operation: { permission: "team.read", effect: "write" },
    });
    const tools = doors.agentTools({ userId: "awa", organizationId: null, request: null });
    const output = await tools.team_setActiveOrganization?.execute?.(
      { organizationId: "nord" },
      { toolCallId: "call-1", messages: [], context: {} },
    );
    expect(output).toMatchObject({ status: "done", output: { activeOrganizationId: "nord" } });
    // What the Koklo agent or a local agent picks is what the screen opens on.
    expect((await awa.me.get()).activeOrganizationId).toBe("nord");
  });
});
