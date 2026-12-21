import type { ActivityEntry } from "@koklo/contract";
import {
  coreActivity,
  corePrivacyRequests,
  coreSpaceModules,
  type Database,
  invitations,
  projectClientInvitations,
  projectCreations,
  projects,
  sessions,
  specChanges,
  specEntities,
  users,
  verifications,
} from "@koklo/db";
import { example, exampleMessages } from "@koklo/example";
import {
  boolean,
  date,
  defineModule,
  defineTable,
  integer,
  person,
  productSpace,
  tablePrivacy,
  text,
} from "@koklo/kit";
import { createMailQueue, MAIL_QUEUE } from "@koklo/mail";
import { eq, sql } from "drizzle-orm";
import type pg from "pg";
import { PgBoss } from "pg-boss";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { loadModules } from "../src/modules.ts";
import { FORMER_MEMBER_AUTHOR } from "../src/privacy/erase.ts";
import { prepareRequest } from "../src/privacy/jobs.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import {
  freshDatabase,
  type Harness,
  harness,
  PUBLIC_URL,
  seedMember,
  TEST_URL,
} from "./helpers.ts";

/**
 * GDPR export and erasure (KO-027), on the real app: Marie (Owner, fr) and Léa (Developer, en) at Studio Lune. The
 * fixture module stands in for a module with a person column (`fixture_sprints.owner_id`); the example module's
 * `example.wave` leaves log entries.
 */

const fixtureSprints = defineTable(
  "fixture_sprints",
  {
    name: text(),
    startsOn: date(),
    points: integer().default(0),
    closed: boolean().default(false),
    ownerId: person().optional(),
  },
  { indexes: [{ columns: ["startsOn"] }] },
);
const fixtureLabels = defineTable(
  "fixture_labels",
  { name: text() },
  { scope: "organization", indexes: [{ columns: ["organizationId", "name"], unique: true }] },
);
const fixture = defineModule({
  id: "fixture",
  name: "Fixture",
  color: "#3b82f6",
  spaces: ["product"],
  permissions: ["fixture.read", "fixture.write"],
  operations: [],
  tables: [fixtureSprints, fixtureLabels],
  migrations: new URL("../../../core/db/test/fixtures/fixture/migrations/", import.meta.url),
  privacy: tablePrivacy([fixtureSprints, fixtureLabels]),
});

const LEA_EMAIL = "lea@example.com";
const modules = loadModules([example, fixture]);

let db: Database;
let pool: pg.Pool;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase([fixture]));
});

afterAll(async () => {
  await pool?.end();
});

const people: Record<string, Actor> = {};

async function world() {
  await seedMember(db, { id: "marie", name: "Marie" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "lea", name: "Léa" }, { id: "lune", role: "dev" });
  await db
    .update(users)
    .set({ locale: "fr-FR", timeZone: "Europe/Paris" })
    .where(eq(users.id, "marie"));
  await db
    .update(users)
    .set({ locale: "en-GB", timeZone: "Africa/Lome" })
    .where(eq(users.id, "lea"));
  const product = await defaultSpaceOf(db, "lune", productSpace, "marie");
  await grantLegacyRole(db, { organizationId: "lune", userId: "marie", role: "owner" });
  await grantLegacyRole(db, { organizationId: "lune", userId: "lea", role: "dev" });
  await db
    .insert(coreSpaceModules)
    .values({ spaceId: product.id, moduleId: "example", organizationId: "lune" });
  const [site] = await db
    .insert(projects)
    .values({
      organizationId: "lune",
      spaceId: product.id,
      name: "vitrine",
      repoOwner: "lune",
      repoName: "vitrine",
    })
    .returning();
  if (!site) throw new Error("project");
  for (const id of ["marie", "lea"]) {
    people[id] = {
      id,
      name: id,
      email: `${id}@example.com`,
      image: null,
      organizationId: "lune",
      role: null,
    };
  }
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    modules,
    messages: [exampleMessages],
  });
  return { h, projectId: site.id, spaceId: product.id };
}

async function call(h: Harness, user: string, operation: string, input: unknown) {
  return h.app.request(`${PUBLIC_URL}/rpc/${operation}`, {
    method: "POST",
    headers: { "x-test-user": user, "content-type": "application/json" },
    body: JSON.stringify({ json: input }),
  });
}

async function screen<T>(h: Harness, user: string, operation: string, input: unknown) {
  const response = await call(h, user, operation, input);
  expect(response.status).toBe(200);
  return ((await response.json()) as { json: T }).json;
}

/** Runs the job of every request handed to the queue so far, as the API's pg-boss worker does. */
async function runJobs(h: Harness) {
  const deps = { db, modules: modules.modules, mailer: h.mailer, publicUrl: PUBLIC_URL };
  for (const requestId of h.privacyRequests.splice(0)) await prepareRequest(deps, requestId);
}

function download(h: Harness, user: string, url: string) {
  return h.app.request(url, { headers: { "x-test-user": user } });
}

const linkIn = (text: string) => text.match(/https?:\/\/\S+/)?.[0] ?? "";

describe("account.exportData (KO-027)", () => {
  it("prepares Léa's archive in a job, emails her the link, and only she downloads it", async () => {
    const { h, projectId, spaceId } = await world();
    await db.execute(
      sql`insert into fixture_sprints (organization_id, space_id, name, starts_on, owner_id)
          values ('lune', ${spaceId}, 'Sprint 1', '2026-12-14', 'lea')`,
    );
    await screen(h, "lea", "example/wave", { projectId, name: "Léa" });

    const asked = await screen<{ requestId: string; status: string }>(
      h,
      "lea",
      "account/exportData",
      {},
    );
    expect(asked.status).toBe("pending");
    expect(h.privacyRequests).toEqual([asked.requestId]);
    expect(h.mail).toEqual([]);

    await runJobs(h);
    expect(h.mail).toHaveLength(1);
    const [mail] = h.mail;
    expect(mail).toMatchObject({ to: LEA_EMAIL, subject: "Your Koklo data is ready" });
    const url = linkIn(mail?.text ?? "");
    expect(url).toContain(`/api/privacy/exports/${asked.requestId}?token=`);

    const response = await download(h, "lea", url);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("attachment");
    const archive = (await response.json()) as Record<string, unknown>;
    expect(archive["koklo/profile.json"]).toMatchObject({ id: "lea", email: LEA_EMAIL });
    expect(archive["koklo/organizations.json"]).toEqual([
      expect.objectContaining({ organizationId: "lune", role: "dev" }),
    ]);
    expect(archive["koklo/activity.json"]).toEqual([
      expect.objectContaining({ operationId: "example.wave" }),
      expect.objectContaining({ operationId: "account.exportData" }),
    ]);
    expect(archive["fixture/lune/fixture_sprints.json"]).toEqual([
      expect.objectContaining({ name: "Sprint 1", ownerId: "lea" }),
    ]);

    expect((await download(h, "marie", url)).status).toBe(404);
    expect((await download(h, "lea", url.replace(/token=.*/, "token=wrong"))).status).toBe(404);
  });
});

describe("organization.export (KO-027)", () => {
  it("is the Owner's: Léa is refused, Marie gets the whole organization", async () => {
    const { h, spaceId, projectId } = await world();
    await db.execute(
      sql`insert into fixture_sprints (organization_id, space_id, name, starts_on, owner_id)
          values ('lune', ${spaceId}, 'Sprint 1', '2026-12-14', 'lea')`,
    );
    await db
      .update(projects)
      .set({ description: "Un site pour le salon.", contentLocale: "fr" })
      .where(eq(projects.id, projectId));
    await db.insert(projectCreations).values({
      projectId,
      mode: "create",
      clientName: "Jeanne",
      clientEmail: "jeanne@salon.fr",
    });
    // A client invited to the project (KO-304): the invitation's side row is part of what the organization holds.
    await db.insert(invitations).values({
      id: "inv-jeanne",
      organizationId: "lune",
      email: "jeanne@salon.fr",
      role: "client",
      status: "pending",
      expiresAt: new Date(Date.now() + 86_400_000),
      inviterId: "marie",
    });
    await db.insert(projectClientInvitations).values({
      invitationId: "inv-jeanne",
      organizationId: "lune",
      projectId,
      name: "Jeanne",
      company: "Salon Lumière",
    });
    expect((await call(h, "lea", "organization/export", {})).status).toBe(403);

    const asked = await screen<{ requestId: string }>(h, "marie", "organization/export", {});
    await runJobs(h);
    const [mail] = h.mail;
    expect(mail).toMatchObject({ to: "marie@example.com", subject: "L'export de lune est prêt" });
    const response = await download(h, "marie", linkIn(mail?.text ?? ""));
    expect(response.status).toBe(200);
    const archive = (await response.json()) as Record<string, unknown>;
    expect(archive["koklo/members.json"]).toHaveLength(2);
    // What the form of a new project held (KO-106): its sentence, its language, the client named.
    expect(archive["koklo/projects.json"]).toEqual([
      expect.objectContaining({ description: "Un site pour le salon.", contentLocale: "fr" }),
    ]);
    expect(archive["koklo/project-creations.json"]).toEqual([
      expect.objectContaining({ clientName: "Jeanne", clientEmail: "jeanne@salon.fr" }),
    ]);
    expect(archive["koklo/project-client-invitations.json"]).toEqual([
      expect.objectContaining({
        projectId,
        name: "Jeanne",
        email: "jeanne@salon.fr",
        company: "Salon Lumière",
        role: "client",
        status: "pending",
      }),
    ]);
    expect(archive["fixture/fixture_sprints.json"]).toHaveLength(1);
    expect(archive["fixture/fixture_labels.json"]).toEqual([]);
    const [row] = await db
      .select()
      .from(corePrivacyRequests)
      .where(eq(corePrivacyRequests.id, asked.requestId));
    expect(row?.tokenHash).not.toContain(linkIn(mail?.text ?? "").split("token=")[1]);
  });
});

/** Every table of every schema of the database: the rows whose text, any column, contains the value. */
async function tablesHolding(value: string): Promise<string[]> {
  const tables = await db.execute<{ table_schema: string; table_name: string }>(
    sql`select table_schema, table_name from information_schema.tables
        where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema')`,
  );
  const holding: string[] = [];
  for (const { table_schema: schema, table_name: name } of tables.rows) {
    const found = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from ${sql.identifier(schema)}.${sql.identifier(name)} as t
          where t::text ilike ${`%${value}%`}`,
    );
    if ((found.rows[0]?.n ?? 0) > 0) holding.push(`${schema}.${name}`);
  }
  return holding;
}

describe("account.erase (KO-027)", () => {
  async function leaEverywhere(projectId: string, spaceId: string) {
    await db.execute(
      sql`insert into fixture_sprints (organization_id, space_id, name, starts_on, owner_id)
          values ('lune', ${spaceId}, 'Sprint 1', '2026-12-14', 'lea')`,
    );
    const [entity] = await db
      .insert(specEntities)
      .values({
        projectId,
        kind: "feature",
        key: "F-001",
        path: "features/F-001.md",
        data: { title: "Panier" },
        updatedBy: "lea",
      })
      .returning();
    if (!entity) throw new Error("entity");
    await db.insert(specChanges).values({
      projectId,
      entityId: entity.id,
      kind: "feature",
      key: "F-001",
      op: "upsert",
      after: { title: "Panier" },
      version: 1,
      authorId: "lea",
      authorName: "Léa",
      authorEmail: LEA_EMAIL,
    });
    const later = new Date(Date.now() + 3_600_000);
    await db
      .insert(sessions)
      .values({ id: "s-lea", token: "t-lea", userId: "lea", expiresAt: later });
    await db.insert(verifications).values({
      id: "v-lea",
      identifier: "hashed-magic-link",
      value: JSON.stringify({ email: LEA_EMAIL, name: "" }),
      expiresAt: later,
    });
    await db.insert(invitations).values({
      id: "i-lea",
      organizationId: "lune",
      email: "Lea@Example.com",
      role: "dev",
      status: "pending",
      expiresAt: later,
      inviterId: "marie",
    });
  }

  it("refuses without the account's email address as confirmation", async () => {
    const { h } = await world();
    const response = await call(h, "lea", "account/erase", { confirmation: "oui" });
    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).toContain("kit.error.eraseConfirmation");
    expect(h.privacyRequests).toEqual([]);
  });

  it("erases Léa: the log shows a former member and no table still holds her email", async () => {
    const { h, projectId, spaceId } = await world();
    await leaEverywhere(projectId, spaceId);
    await screen(h, "lea", "example/wave", { projectId, name: "Léa" });
    // She was the client named in the form of a project (KO-106): her name and address are not kept.
    await db.insert(projectCreations).values({
      projectId,
      mode: "create",
      clientName: "Léa",
      clientEmail: LEA_EMAIL,
      clientCompany: "Salon de Léa",
    });
    // Her address typed into a log parameter by someone else: the entry stays, the address goes.
    await screen(h, "marie", "example/wave", { projectId, name: `Bonjour ${LEA_EMAIL}` });
    // Her name quoted by someone else: it goes as a whole word, never inside another one.
    await screen(h, "marie", "example/wave", { projectId, name: "Merci LÉA, salut Léandre" });
    expect(await tablesHolding(LEA_EMAIL)).not.toEqual([]);

    const asked = await screen<{ status: string }>(h, "lea", "account/erase", {
      confirmation: ` ${LEA_EMAIL.toUpperCase()} `,
    });
    expect(asked.status).toBe("pending");
    // Signed out everywhere at once; the job erases her.
    expect(await db.select().from(sessions).where(eq(sessions.userId, "lea"))).toEqual([]);
    await runJobs(h);

    const { items } = await screen<{ items: ActivityEntry[] }>(h, "marie", "activity/list", {
      projectId,
    });
    const waves = items.filter((entry) => entry.operationId === "example.wave");
    expect(waves.map((entry) => entry.author)).toEqual(["Marie", "Marie", "Ancien membre"]);
    expect(waves.map((entry) => entry.text)).toEqual([
      "Merci —, salut Léandre a fait coucou",
      "Bonjour — a fait coucou",
      "— a fait coucou",
    ]);
    // The erasure's own entry stays too, without her.
    const [erasure] = await db
      .select()
      .from(coreActivity)
      .where(eq(coreActivity.operationId, "account.erase"));
    expect(erasure).toMatchObject({ actorKind: "person", userId: null });

    expect(await tablesHolding(LEA_EMAIL)).toEqual([]);
    // The company she typed in the form goes with her name and address.
    expect((await db.select().from(projectCreations))[0]).toMatchObject({
      clientName: null,
      clientEmail: null,
      clientCompany: null,
    });
    const [sprint] = (
      await db.execute<{ name: string; owner_id: string | null }>(
        sql`select name, owner_id from fixture_sprints`,
      )
    ).rows;
    expect(sprint).toEqual({ name: "Sprint 1", owner_id: null });
    const [change] = await db.select().from(specChanges);
    expect(change).toMatchObject({
      authorId: FORMER_MEMBER_AUTHOR.id,
      authorName: FORMER_MEMBER_AUTHOR.name,
      after: { title: "Panier" },
    });
    expect(await db.select().from(users).where(eq(users.id, "lea"))).toEqual([]);
    expect(await db.select({ id: coreActivity.id }).from(coreActivity)).toHaveLength(4);
    const params = await db.select({ params: coreActivity.messageParams }).from(coreActivity);
    expect(JSON.stringify(params)).not.toMatch(/Léa\b|LÉA/);
  });

  it("deletes Léa's emails still waiting in the queue, and only those", async () => {
    await db.execute(sql`drop schema if exists pgboss cascade`);
    const boss = new PgBoss(TEST_URL);
    boss.on("error", () => undefined);
    await boss.start();
    try {
      await createMailQueue(boss);
      const { h } = await world();
      const notice = {
        template: "clientCode",
        organization: "Lune",
        code: "1",
        expiresInMinutes: 5,
      };
      const send = (data: object) => boss.send(MAIL_QUEUE, data);
      await send({ to: { email: "Lea@Example.com" }, content: notice });
      await send({ to: { userId: "lea" }, content: notice });
      await send({
        to: { email: "marie@example.com" },
        content: { ...notice, template: "invitation", inviter: "Léa", url: "x", expiresAt: "x" },
      });
      await send({ to: { email: "marie@example.com" }, content: notice });
      // Not Léa's, and another queue.
      await boss.createQueue("other");
      await boss.send("other", { to: { email: LEA_EMAIL } });
      await call(h, "lea", "account/erase", { confirmation: LEA_EMAIL });
      await runJobs(h);

      const left = await db.execute<{ name: string; data: { to: { email?: string } } }>(
        sql`select name, data from pgboss.job order by name, created_on`,
      );
      expect(left.rows.map((row) => [row.name, row.data.to.email])).toEqual([
        [MAIL_QUEUE, "marie@example.com"],
        ["other", LEA_EMAIL],
      ]);
    } finally {
      await boss.stop({ graceful: false });
      await db.execute(sql`drop schema if exists pgboss cascade`);
    }
  });

  it("lets the Owner erase a member who belongs nowhere else, never a member of other organizations", async () => {
    const { h } = await world();
    await seedMember(db, { id: "karim", name: "Karim" }, { id: "lune", role: "dev" });
    await seedMember(db, { id: "karim", name: "Karim" }, { id: "soleil", role: "owner" });
    const refused = await call(h, "marie", "account/erase", {
      userId: "karim",
      confirmation: "karim@example.com",
    });
    expect(refused.status).toBe(403);
    expect(JSON.stringify(await refused.json())).toContain("kit.error.eraseOtherOrganizations");

    expect(
      (
        await call(h, "lea", "account/erase", {
          userId: "marie",
          confirmation: "marie@example.com",
        })
      ).status,
    ).toBe(403);
    expect(
      (await call(h, "marie", "account/erase", { userId: "nobody", confirmation: "x" })).status,
    ).toBe(404);

    await screen(h, "marie", "account/erase", { userId: "lea", confirmation: LEA_EMAIL });
    await runJobs(h);
    expect(await tablesHolding(LEA_EMAIL)).toEqual([]);
  });

  it("refuses to leave the organization without an Owner", async () => {
    const { h } = await world();
    const response = await call(h, "marie", "account/erase", { confirmation: "marie@example.com" });
    expect(response.status).toBe(409);
    expect(JSON.stringify(await response.json())).toContain("kit.error.lastOwner");
  });
});
