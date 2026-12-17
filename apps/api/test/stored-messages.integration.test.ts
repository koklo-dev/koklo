import type { ActivityEntry, Notification } from "@koklo/contract";
import {
  coreActivity,
  coreNotifications,
  coreSpaceModules,
  type Database,
  invitations,
  organizations,
  projects,
  users,
} from "@koklo/db";
import { example, exampleMessages } from "@koklo/example";
import { createFormatter, productSpace } from "@koklo/kit";
import { eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { operationDoorsOf } from "../src/app.ts";
import type { Actor, ApiDeps } from "../src/deps.ts";
import { loadModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import {
  createOrganizationAs,
  freshDatabase,
  type Harness,
  harness,
  PUBLIC_URL,
  seedMember,
} from "./helpers.ts";

/**
 * Messages, not sentences (ADR 0007, KO-024): the activity log and the bell store a message key and its parameters,
 * rendered when read in the reader's language and time zone; emails are rendered when sent, in the recipient's.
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

const modules = loadModules([example]);
const people: Record<string, Actor> = {};

const prefer = (id: string, locale: string, timeZone: string) =>
  db.update(users).set({ locale, timeZone }).where(eq(users.id, id));

/**
 * Atelier Lumière: Awa (Owner, `fr-FR`, Lomé) and Moussa (Developer, `en-GB`, London). The example module stands in
 * for the idea module: `example.wave` is the write that leaves a log entry, as `idea.publish` will.
 */
async function world() {
  await seedMember(db, { id: "awa", name: "Awa" }, { id: "lumiere", role: "owner" });
  await seedMember(db, { id: "moussa", name: "Moussa" }, { id: "lumiere", role: "dev" });
  await prefer("awa", "fr-FR", "Africa/Lome");
  await prefer("moussa", "en-GB", "Europe/London");
  const product = await defaultSpaceOf(db, "lumiere", productSpace, "awa");
  await grantLegacyRole(db, { organizationId: "lumiere", userId: "awa", role: "owner" });
  await grantLegacyRole(db, { organizationId: "lumiere", userId: "moussa", role: "dev" });
  await db
    .insert(coreSpaceModules)
    .values({ spaceId: product.id, moduleId: "example", organizationId: "lumiere" });
  const [site] = await db
    .insert(projects)
    .values({
      organizationId: "lumiere",
      spaceId: product.id,
      name: "portail",
      repoOwner: "lumiere",
      repoName: "portail",
    })
    .returning();
  if (!site) throw new Error("project");
  for (const id of ["awa", "moussa"]) {
    people[id] = {
      id,
      name: id,
      email: `${id}@example.com`,
      image: null,
      organizationId: "lumiere",
      role: null,
    };
  }
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    modules,
    messages: [exampleMessages],
  });
  return { h, projectId: site.id };
}

/** A call on the screen door, with a browser that asks for the other language: the saved one must win. */
async function screen<T>(h: Harness, user: string, operation: string, input: unknown) {
  const response = await h.app.request(`${PUBLIC_URL}/rpc/${operation}`, {
    method: "POST",
    headers: {
      "x-test-user": user,
      "content-type": "application/json",
      "accept-language": user === "awa" ? "en" : "fr",
    },
    body: JSON.stringify({ json: input }),
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as { json: T }).json;
}

/** The Koklo agent's tools for a person (the agent door), to read what an agent reads. */
function agentToolsOf(userId: string) {
  return operationDoorsOf({ db } as ApiDeps, {
    authHandler: async () => new Response(null, { status: 204 }),
    authSecret: "unused",
    publicUrl: PUBLIC_URL,
    loginMethods: { github: false, magicLink: false },
    modules,
    messages: [exampleMessages],
  }).agentTools({ userId, organizationId: "lumiere", request: null });
}

const at = (date: Date, locale: string, timeZone: string) =>
  createFormatter(locale, timeZone).dateTime(date);

describe("the activity log, rendered for its reader (KO-024)", () => {
  it("shows Moussa (en) in English what Awa (fr) did, and Awa in French", async () => {
    const { h, projectId } = await world();
    await screen(h, "awa", "example/wave", { projectId, name: "Awa" });

    // Stored: a key and its parameters, no sentence in any language.
    const [stored] = await db.select().from(coreActivity);
    expect(stored).toMatchObject({
      operationId: "example.wave",
      messageKey: "example.log.waved",
      messageParams: { name: "Awa" },
      userId: "awa",
    });

    const forMoussa = await screen<{ items: ActivityEntry[] }>(h, "moussa", "activity/list", {
      projectId,
    });
    const occurredAt = stored?.occurredAt ?? new Date();
    expect(forMoussa.items).toEqual([
      {
        id: stored?.id,
        operationId: "example.wave",
        door: "screen",
        version: null,
        message: { key: "example.log.waved", params: { name: "Awa" } },
        author: "Awa",
        text: "Awa waved",
        occurredAt: occurredAt.toISOString(),
        when: at(occurredAt, "en-GB", "Europe/London"),
      },
    ]);

    const forAwa = await screen<{ items: ActivityEntry[] }>(h, "awa", "activity/list", {
      projectId,
    });
    expect(forAwa.items[0]).toMatchObject({
      author: "Awa",
      text: "Awa a fait coucou",
      when: at(occurredAt, "fr-FR", "Africa/Lome"),
    });
  });

  it("gives an agent acting for Moussa the same English text", async () => {
    const { h, projectId } = await world();
    await screen(h, "awa", "example/wave", { projectId, name: "Awa" });
    const output = await agentToolsOf("moussa").activity_list?.execute?.(
      { projectId },
      { toolCallId: "call-1", messages: [], context: {} },
    );
    expect(JSON.stringify(output)).toContain('"text":"Awa waved"');
  });

  it("reads 'Action in idea' for an entry of a removed module, never an error", async () => {
    const { h, projectId } = await world();
    await db.insert(coreActivity).values({
      organizationId: "lumiere",
      projectId,
      actorKind: "person",
      userId: "awa",
      door: "screen",
      operationId: "idea.publish",
      messageKey: "idea.log.published",
      messageParams: { version: "0.1.0" },
    });
    const forMoussa = await screen<{ items: ActivityEntry[] }>(h, "moussa", "activity/list", {
      projectId,
    });
    expect(forMoussa.items.map((entry) => entry.text)).toEqual(["Action in idea"]);
    const forAwa = await screen<{ items: ActivityEntry[] }>(h, "awa", "activity/list", {
      projectId,
    });
    expect(forAwa.items.map((entry) => entry.text)).toEqual(["Action dans idea"]);
  });

  it("reads 'Former member' once the author was erased, and Koklo for the platform", async () => {
    const { h, projectId } = await world();
    const entry = {
      organizationId: "lumiere",
      projectId,
      operationId: "example.wave",
      messageKey: "example.log.waved",
      messageParams: { name: "Awa" },
    };
    await db.insert(coreActivity).values([
      { ...entry, actorKind: "person", userId: null, door: "screen" },
      { ...entry, actorKind: "system", userId: null, door: null },
    ]);
    const { items } = await screen<{ items: ActivityEntry[] }>(h, "moussa", "activity/list", {
      projectId,
    });
    expect(items.map((item) => item.author).sort()).toEqual(["Former member", "Koklo"]);
  });

  it("refuses the log of a project the reader cannot see", async () => {
    const { h, projectId } = await world();
    await seedMember(db, { id: "sol", name: "Sol" }, { id: "soleil", role: "owner" });
    people.sol = { ...(people.awa as Actor), id: "sol", organizationId: "soleil" };
    const response = await h.app.request(`${PUBLIC_URL}/rpc/activity/list`, {
      method: "POST",
      headers: { "x-test-user": "sol", "content-type": "application/json" },
      body: JSON.stringify({ json: { projectId } }),
    });
    expect(response.status).toBe(404);
  });
});

describe("the bell, rendered for its reader (KO-024)", () => {
  it("gives Moussa his notifications in English, with a generic text for a removed module", async () => {
    const { h } = await world();
    const base = { organizationId: "lumiere", userId: "moussa", app: "sync" };
    await db.insert(coreNotifications).values([
      {
        ...base,
        messageKey: "kit.notification.syncConflict",
        messageParams: { item: "F-003" },
        detailKey: "kit.notification.detail.sync",
        createdAt: new Date("2026-12-14T09:00:00Z"),
      },
      { ...base, messageKey: "idea.notification.published", createdAt: new Date("2026-12-13") },
    ]);
    const { items } = await screen<{ items: Notification[] }>(
      h,
      "moussa",
      "notifications/list",
      {},
    );
    expect(items.map(({ text, detailText }) => ({ text, detailText }))).toEqual([
      { text: "Conflict to resolve on F-003", detailText: "Sync · changed in Koklo and on GitHub" },
      { text: "Action in idea", detailText: null },
    ]);
  });
});

describe("no column holds a rendered sentence (KO-024)", () => {
  const columnsOf = async (table: string) =>
    (
      await db.execute<{ column_name: string }>(
        sql`select column_name from information_schema.columns
            where table_schema = 'public' and table_name = ${table} order by column_name`,
      )
    ).rows.map((row) => row.column_name);

  // A new column that holds text shown to people must be a message key and its params, never the text itself.
  const sentenceLike =
    /(^|_)(text|title|body|sentence|label|summary|description|content|rendered)(_|$)/;

  it("core_notifications stores a message key and its parameters only", async () => {
    const columns = await columnsOf("core_notifications");
    expect(columns).toEqual(
      [
        "app",
        "created_at",
        "detail_key",
        "detail_params",
        "id",
        "message_key",
        "message_params",
        "organization_id",
        "path",
        "project_id",
        "read_at",
        "space_id",
        "user_id",
      ].sort(),
    );
    expect(columns.filter((name) => sentenceLike.test(name))).toEqual([]);
  });

  it("core_activity and core_events store keys, parameters and payloads only", async () => {
    const activity = await columnsOf("core_activity");
    expect(activity).toEqual(
      [
        "actor_id",
        "actor_kind",
        "door",
        "id",
        "message_key",
        "message_params",
        "occurred_at",
        "operation_id",
        "organization_id",
        "project_id",
        "space_id",
        "user_id",
        "version",
      ].sort(),
    );
    const events = await columnsOf("core_events");
    expect(events.filter((name) => sentenceLike.test(name))).toEqual([]);
    expect(activity.filter((name) => sentenceLike.test(name))).toEqual([]);
  });
});

describe("emails, rendered when sent in the recipient's language and time zone (KO-024)", () => {
  async function post(h: Harness, path: string, body: unknown, headers: Record<string, string>) {
    return h.app.fetch(
      new Request(`${PUBLIC_URL}/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: PUBLIC_URL, ...headers },
        body: JSON.stringify(body),
      }),
    );
  }

  async function signIn(h: Harness, email: string, name: string): Promise<string> {
    await post(h, "/sign-in/magic-link", { email, name, callbackURL: "/" }, {});
    const link = h.mail.at(-1)?.text.match(/https?:\/\/\S+/)?.[0];
    const verified = await h.app.fetch(new Request(link as string, { redirect: "manual" }));
    return verified.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
  }

  it("writes the sign-in link in the browser's language, then in the person's saved one", async () => {
    const h = harness(db);
    const ask = (language: string) =>
      post(
        h,
        "/sign-in/magic-link",
        { email: "moussa@example.com", callbackURL: "/" },
        { "accept-language": language },
      );
    await ask("en-GB,en;q=0.9");
    expect(h.mail.at(-1)).toMatchObject({
      to: "moussa@example.com",
      subject: "Your Koklo sign-in link",
    });
    expect(h.mail.at(-1)?.text).toMatch(/Here is your link to get into Koklo/);
    expect(h.mail.at(-1)?.text).toMatch(/valid for 15 minutes, once only/);

    await signIn(h, "moussa@example.com", "Moussa");
    await db
      .update(users)
      .set({ locale: "fr-FR", timeZone: "Africa/Lome" })
      .where(eq(users.email, "moussa@example.com"));
    await ask("en");
    expect(h.mail.at(-1)?.subject).toBe("Votre lien de connexion à Koklo");
    expect(h.mail.at(-1)?.text).toMatch(/valables 15 minutes, une seule fois/);
  });

  it("writes an invitation in the invitee's language, its expiry in her time zone", async () => {
    const h = harness(db);
    const awa = await signIn(h, "awa@example.com", "Awa");
    const created = await createOrganizationAs(h, awa, {
      name: "Atelier Lumière",
      slug: "lumiere",
    });
    const organization = (await created.json()) as { id: string };
    await db
      .update(organizations)
      .set({ defaultLocale: "fr-FR", defaultTimeZone: "Africa/Lome" })
      .where(eq(organizations.id, organization.id));
    // Moussa already has an account, in English and in London.
    await db.insert(users).values({
      id: "moussa",
      name: "Moussa",
      email: "moussa@example.com",
      locale: "en-GB",
      timeZone: "Europe/London",
    });
    const invite = (email: string) =>
      post(
        h,
        "/organization/invite-member",
        { email, role: "dev" },
        { cookie: awa, "accept-language": "en" },
      );
    const expiryOf = async (email: string, locale: string, timeZone: string) => {
      const [row] = await db.select().from(invitations).where(eq(invitations.email, email));
      return createFormatter(locale, timeZone).dateTime(row?.expiresAt ?? Number.NaN, {
        dateStyle: "long",
        timeStyle: "short",
      });
    };

    // Léa has no account yet: the organization's defaults, not the inviter's browser.
    await invite("lea@example.com");
    const toLea = h.mail.at(-1);
    expect(toLea?.subject).toBe("Awa vous invite sur Koklo");
    expect(toLea?.text).toContain("Awa vous invite à rejoindre Atelier Lumière sur Koklo");
    expect(toLea?.text).toContain(
      `valable jusqu'au ${await expiryOf("lea@example.com", "fr-FR", "Africa/Lome")}.`,
    );

    await invite("moussa@example.com");
    const toMoussa = h.mail.at(-1);
    expect(toMoussa?.subject).toBe("Awa invites you to Koklo");
    expect(toMoussa?.text).toContain("Awa invites you to join Atelier Lumière on Koklo");
    expect(toMoussa?.text).toContain(
      `valid until ${await expiryOf("moussa@example.com", "en-GB", "Europe/London")}.`,
    );
  });
});
