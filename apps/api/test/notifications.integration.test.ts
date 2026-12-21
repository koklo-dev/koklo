import type { CoreOperationsContract, Role } from "@koklo/contract";
import { coreRoleGrants, coreShares, coreSpaceModules, type Database, projects } from "@koklo/db";
import { notifyPerson } from "@koklo/events";
import {
  type AnyModule,
  clientSpace,
  defineModule,
  defineSearch,
  KitManifestError,
  productSpace,
} from "@koklo/kit";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { readLimits } from "../src/limits/config.ts";
import { pgRateLimitStore } from "../src/limits/rate-limit-store.ts";
import { loadModules } from "../src/modules.ts";
import { coreOperations } from "../src/operations/core.ts";
import { createOperationRegistry } from "../src/operations/registry.ts";
import { createSpace, defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

let db: Database;
let pool: pg.Pool;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
});

afterAll(async () => {
  await pool?.end();
});

const PEOPLE: Record<string, { name: string; role: Role }> = {
  jo: { name: "Jo", role: "owner" },
  marie: { name: "Marie", role: "client" },
};

const actorOf = (request: Request): Actor | undefined => {
  const id = request.headers.get("x-user");
  const person = id ? PEOPLE[id] : undefined;
  if (!id || !person) return undefined;
  return {
    id,
    name: person.name,
    email: `${id}@example.com`,
    image: null,
    organizationId: "lune",
    role: person.role,
  };
};

/** A module standing in for Tickets: its search answers with the query, the project, and who asked. */
const asked: { query: string; projectId: string | null }[] = [];
const notes = defineModule({
  id: "notes",
  name: "Notes",
  color: "#3b82f6",
  spaces: ["product"],
  permissions: ["notes.read"],
  operations: [
    defineSearch({
      module: "notes",
      permission: "notes.read",
      async run({ input }) {
        asked.push({ query: input.query, projectId: input.projectId });
        return {
          items: [
            {
              id: "N-1",
              title: `Annuler un rendez-vous (${input.query})`,
              detail: { key: "notes.search.inProject" },
              app: "notes",
              path: "/notes/N-1",
            },
          ],
        };
      },
    }),
  ],
});
const broken = defineModule({
  id: "broken",
  name: "Broken",
  color: "#3b82f6",
  spaces: ["product"],
  permissions: ["broken.read"],
  operations: [
    defineSearch({
      module: "broken",
      permission: "broken.read",
      run: () => Promise.reject(new Error("index unavailable")),
    }),
  ],
});

async function lune() {
  await seedMember(db, { id: "jo", name: "Jo" }, { id: "lune", role: "owner" });
  await seedMember(db, { id: "marie", name: "Marie" }, { id: "lune", role: "client" });
  await seedMember(db, { id: "awa", name: "Awa" }, { id: "soleil", role: "owner" });
  const product = await defaultSpaceOf(db, "lune", productSpace, "jo");
  const salon = await createSpace(db, { organizationId: "lune", template: clientSpace });
  await grantLegacyRole(db, { organizationId: "lune", userId: "jo", role: "owner" });
  await db.insert(coreRoleGrants).values({
    organizationId: "lune",
    userId: "marie",
    scope: "space",
    scopeId: salon.id,
    role: "client",
  });
  await db.insert(coreSpaceModules).values([
    { organizationId: "lune", spaceId: product.id, moduleId: "notes" },
    { organizationId: "lune", spaceId: product.id, moduleId: "broken" },
  ]);
  const [site] = await db
    .insert(projects)
    .values({
      organizationId: "lune",
      spaceId: product.id,
      name: "site",
      repoOwner: "lune",
      repoName: "site",
    })
    .returning();
  if (!site) throw new Error("project");
  await db.insert(coreShares).values({
    organizationId: "lune",
    resourceKind: "project",
    resourceId: site.id,
    fromSpaceId: product.id,
    toSpaceId: salon.id,
  });
  return { site };
}

type Client = ContractRouterClient<CoreOperationsContract>;

/** The core's operations through the screen door, `/rpc/notifications/…` and `/rpc/search/query` (KO-003). */
function clientAs(user: string, modules: readonly AnyModule[] = [notes, broken]): Client {
  const h = harness(db, { as: actorOf, modules: loadModules(modules) });
  return createORPCClient(
    new RPCLink({
      url: `${PUBLIC_URL}/rpc`,
      headers: { "x-user": user },
      fetch: async (request) => h.app.fetch(request as Request),
    }),
  );
}

const tell = (userId: string, organizationId: string, minutesAgo: number, read = false) =>
  notifyPerson(db, {
    organizationId,
    userId,
    app: "sync",
    message: { key: "kit.notification.syncConflict", params: { item: `F-${minutesAgo}` } },
    createdAt: new Date(Date.UTC(2026, 1, 12, 10, 0) - minutesAgo * 60_000),
    readAt: read ? new Date() : null,
  });

describe("notifications (KO-011)", () => {
  it("lists the person's own notifications, newest first, as keys and params, in batches", async () => {
    await lune();
    for (const minutes of [1, 2, 3]) await tell("jo", "lune", minutes);
    await tell("jo", "lune", 4, true);
    await tell("marie", "lune", 1);
    await tell("awa", "soleil", 1);

    const jo = clientAs("jo");
    const first = await jo.notifications.list({ limit: 2 });
    expect(first.unread).toBe(3);
    expect(first.hasMore).toBe(true);
    expect(first.items.map((item) => item.message)).toEqual([
      { key: "kit.notification.syncConflict", params: { item: "F-1" } },
      { key: "kit.notification.syncConflict", params: { item: "F-2" } },
    ]);
    const older = await jo.notifications.list({ limit: 2, before: first.items[1]?.createdAt });
    expect(older.items.map((item) => [item.message.params.item, item.read])).toEqual([
      ["F-3", false],
      ["F-4", true],
    ]);
    expect(older.hasMore).toBe(false);

    const marie = await clientAs("marie").notifications.list({});
    expect(marie.items).toHaveLength(1);
    expect(marie.unread).toBe(1);
  });

  it("marks one or all as read, never someone else's", async () => {
    await lune();
    const one = await tell("jo", "lune", 1);
    await tell("jo", "lune", 2);
    await tell("marie", "lune", 1);
    const jo = clientAs("jo");
    expect(await jo.notifications.markRead({ ids: [one] })).toEqual({ unread: 1 });
    expect(await jo.notifications.markAllRead({})).toEqual({ unread: 0 });
    expect((await clientAs("marie").notifications.list({})).unread).toBe(1);
  });
});

describe("search ⌘K (KO-011)", () => {
  it("groups the results of each module the person may search, and skips a failing module", async () => {
    const { site } = await lune();
    asked.length = 0;
    const result = await clientAs("jo").search.query({ query: " annul ", projectId: site.id });
    expect(result.groups).toEqual([
      {
        module: "notes",
        items: [
          {
            id: "N-1",
            title: "Annuler un rendez-vous (annul)",
            detail: { key: "notes.search.inProject", params: {} },
            app: "notes",
            path: "/notes/N-1",
          },
        ],
      },
    ]);
    expect(asked).toEqual([{ query: "annul", projectId: site.id }]);
  });

  it("asks no module the client may not use", async () => {
    const { site } = await lune();
    asked.length = 0;
    const result = await clientAs("marie").search.query({ query: "annul", projectId: site.id });
    expect(result.groups).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("does not find a project of another organization, and answers nothing without sources", async () => {
    await lune();
    asked.length = 0;
    const elsewhere = "0d1e0000-0000-4000-8000-0000000000ff";
    await expect(
      clientAs("jo").search.query({ query: "annul", projectId: elsewhere }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await clientAs("jo", []).search.query({ query: "annul" })).groups).toEqual([]);
    expect(asked).toEqual([]);
  });
});

/** The counters and limits the invitation emails count against. */
const limitsOf = (database: Database) => ({
  rateLimits: pgRateLimitStore(database),
  limits: readLimits({}),
});

describe("core operations on the three doors (ADR 0005)", () => {
  it("registers the bell and search ⌘K next to the modules' operations", () => {
    const registry = createOperationRegistry(
      loadModules([notes]),
      coreOperations({ db, modules: [notes], publicUrl: "http://koklo.test", ...limitsOf(db) }),
    );
    expect(registry.get("notifications.markAllRead")).toMatchObject({
      platform: true,
      route: "/rpc/notifications/markAllRead",
      tool: "notifications_markAllRead",
    });
    expect(registry.get("search.query")).toMatchObject({ platform: true, tool: "search_query" });
    expect(registry.get("notes.search")).toMatchObject({ platform: false, tool: "notes_search" });
  });

  it("refuses a module named like a core operation's owner", () => {
    const named = defineModule({ ...notes, id: "notifications", permissions: [], operations: [] });
    const validated = loadModules([notes]);
    const clashing = {
      ...validated,
      modules: [named],
      operations: [{ ...notes.operations[0], id: "notifications.search" }],
    };
    expect(() =>
      createOperationRegistry(
        clashing,
        coreOperations({ db, modules: [], publicUrl: "http://koklo.test", ...limitsOf(db) }),
      ),
    ).toThrow(KitManifestError);
  });

  it("asks for a session", async () => {
    await lune();
    await expect(clientAs("nobody").notifications.list({})).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
