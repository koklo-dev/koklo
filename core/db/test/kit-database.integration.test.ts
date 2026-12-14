import { Forbidden, Invalid, type KitDatabase } from "@koklo/kit";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  coreShares,
  coreSpaces,
  createKitDatabase,
  type Database,
  organizations,
  runMigrations,
  type SpaceReach,
} from "../src/index.ts";
import { fixtureLabels, fixtureModule, fixtureSprints } from "./fixtures/modules.ts";
import { emptyDatabase } from "./helpers.ts";

let db: Database;
let pool: pg.Pool;
/** Two organizations; Lune has a Product space and Salon Lumière's Client space. */
const ids = { lune: "lune", soleil: "soleil", product: "", client: "", soleilProduct: "" };

async function space(organizationId: string, template: string): Promise<string> {
  const [row] = await db
    .insert(coreSpaces)
    .values({ organizationId, template })
    .returning({ id: coreSpaces.id });
  if (!row) throw new Error("space");
  return row.id;
}

function kitDb(organizationId: string, spaceId: string | null, spaces: SpaceReach): KitDatabase {
  return createKitDatabase(db, { organizationId, spaceId, spaces });
}

const names = (rows: readonly { name: string }[]) => rows.map((row) => row.name).sort();

beforeAll(async () => {
  ({ db, pool } = await emptyDatabase());
  await runMigrations(db, [fixtureModule]);
  await db.insert(organizations).values([
    { id: ids.lune, name: "Lune", slug: "lune" },
    { id: ids.soleil, name: "Soleil", slug: "soleil" },
  ]);
  ids.product = await space(ids.lune, "product");
  ids.client = await space(ids.lune, "client");
  ids.soleilProduct = await space(ids.soleil, "product");
  // The platform writes the fixtures: one sprint per space, plus one Product sprint shared with the Client space.
  const lune = kitDb(ids.lune, ids.product, "organization");
  await lune.insert(fixtureSprints, { name: "Product 1", startsOn: "2026-02-02" });
  const shared = await lune.insert(fixtureSprints, {
    name: "Product shared",
    startsOn: "2026-02-16",
  });
  await lune.insert(fixtureSprints, {
    name: "Client 1",
    startsOn: "2026-02-02",
    spaceId: ids.client,
  });
  await kitDb(ids.soleil, ids.soleilProduct, "organization").insert(fixtureSprints, {
    name: "Soleil 1",
    startsOn: "2026-03-02",
  });
  await db.insert(coreShares).values({
    organizationId: ids.lune,
    resourceKind: "fixture_sprints",
    resourceId: shared.id,
    fromSpaceId: ids.product,
    toSpaceId: ids.client,
  });
});

afterAll(async () => {
  await pool.end();
});

describe("ctx.db filters by organization (KO-008)", () => {
  it("lets each organization see only its own sprints", async () => {
    const lune = kitDb(ids.lune, ids.product, "organization");
    const soleil = kitDb(ids.soleil, ids.soleilProduct, "organization");
    expect(names(await lune.select(fixtureSprints))).toEqual([
      "Client 1",
      "Product 1",
      "Product shared",
    ]);
    expect(names(await soleil.select(fixtureSprints))).toEqual(["Soleil 1"]);
    const [theirs] = await soleil.select(fixtureSprints);
    expect(await lune.get(fixtureSprints, theirs?.id ?? "")).toBeUndefined();
    expect(await lune.update(fixtureSprints, { id: theirs?.id ?? "" }, { name: "Stolen" })).toEqual(
      [],
    );
    expect(await lune.delete(fixtureSprints, { id: theirs?.id ?? "" })).toBe(0);
  });

  it("keeps organization-wide tables to the organization, with no space", async () => {
    const lune = kitDb(ids.lune, null, new Set());
    const label = await lune.insert(fixtureLabels, { name: "urgent" });
    expect(label).toMatchObject({ organizationId: ids.lune, name: "urgent" });
    expect(label).not.toHaveProperty("spaceId");
    await kitDb(ids.soleil, null, new Set()).insert(fixtureLabels, { name: "urgent" });
    expect(names(await lune.select(fixtureLabels))).toEqual(["urgent"]);
    await expect(
      lune.insert(fixtureLabels, { name: "other", organizationId: ids.soleil }),
    ).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("ctx.db filters by space (KO-008)", () => {
  it("shows a person of the Client space its rows and those shared with it", async () => {
    const marie = kitDb(ids.lune, ids.client, new Set([ids.client]));
    expect(names(await marie.select(fixtureSprints))).toEqual(["Client 1", "Product shared"]);
    const developer = kitDb(ids.lune, ids.product, new Set([ids.product]));
    expect(names(await developer.select(fixtureSprints))).toEqual(["Product 1", "Product shared"]);
  });

  it("filters, orders and pages inside the scope", async () => {
    const lune = kitDb(ids.lune, ids.product, "organization");
    const rows = await lune.select(fixtureSprints, {
      where: { startsOn: "2026-02-02" },
      orderBy: [{ column: "name", direction: "desc" }],
    });
    expect(rows.map((row) => row.name)).toEqual(["Product 1", "Client 1"]);
    const page = await lune.select(fixtureSprints, { orderBy: "name", limit: 1, offset: 1 });
    expect(page.map((row) => row.name)).toEqual(["Product 1"]);
    expect(await lune.select(fixtureSprints, { where: { name: [] } })).toEqual([]);
    expect(
      await lune.select(fixtureSprints, { where: { ownerId: null, closed: false } }),
    ).toHaveLength(3);
  });
});

describe("ctx.db writes (KO-008)", () => {
  it("writes only where the person reaches; shared rows stay read-only", async () => {
    const marie = kitDb(ids.lune, ids.client, new Set([ids.client]));
    const own = await marie.insert(fixtureSprints, { name: "Client 2", startsOn: "2026-03-02" });
    expect(own).toMatchObject({ organizationId: ids.lune, spaceId: ids.client, points: 0 });
    await expect(
      marie.insert(fixtureSprints, {
        name: "Intrusion",
        startsOn: "2026-03-02",
        spaceId: ids.product,
      }),
    ).rejects.toBeInstanceOf(Forbidden);
    expect(await marie.update(fixtureSprints, { name: "Product shared" }, { points: 8 })).toEqual(
      [],
    );
    expect(await marie.update(fixtureSprints, { name: "Product 1" }, { points: 8 })).toEqual([]);
    await expect(
      marie.update(fixtureSprints, { id: own.id }, { spaceId: ids.product }),
    ).rejects.toBeInstanceOf(Forbidden);
    const [changed] = await marie.update(fixtureSprints, { id: own.id }, { points: 3 });
    expect(changed?.points).toBe(3);
    expect(changed && changed.updatedAt >= own.updatedAt).toBe(true);
    await marie.delete(fixtureSprints, { id: own.id });
  });

  it("leaves shared rows and other spaces' rows alone on delete", async () => {
    const marie = kitDb(ids.lune, ids.client, new Set([ids.client]));
    const own = await marie.insert(fixtureSprints, { name: "Client 3", startsOn: "2026-03-02" });
    expect(await marie.delete(fixtureSprints, { name: ["Product shared", "Product 1"] })).toBe(0);
    expect(await marie.delete(fixtureSprints, { id: own.id })).toBe(1);
  });

  it("needs a space to insert space data", async () => {
    await expect(
      kitDb(ids.lune, null, new Set([ids.product])).insert(fixtureSprints, {
        name: "Nowhere",
        startsOn: "2026-03-02",
      }),
    ).rejects.toBeInstanceOf(Invalid);
  });

  it("asks for the reached spaces once per context", async () => {
    let calls = 0;
    const marie = kitDb(ids.lune, ids.client, () => {
      calls += 1;
      return Promise.resolve(new Set([ids.client]));
    });
    await marie.select(fixtureSprints);
    await marie.select(fixtureSprints);
    await marie.transaction((tx) => tx.select(fixtureSprints));
    expect(calls).toBe(1);
  });
});

describe("ctx.db.unscoped() and transactions (KO-008)", () => {
  it("drops the filters only when asked", async () => {
    const marie = kitDb(ids.lune, ids.client, new Set([ids.client]));
    expect(names(await marie.unscoped().select(fixtureSprints))).toEqual([
      "Client 1",
      "Product 1",
      "Product shared",
      "Soleil 1",
    ]);
  });

  it("rolls back every write of a failed transaction, with the filters still on", async () => {
    const marie = kitDb(ids.lune, ids.client, new Set([ids.client]));
    await expect(
      marie.transaction(async (tx) => {
        await tx.insert(fixtureSprints, { name: "Rolled back", startsOn: "2026-04-06" });
        expect(names(await tx.select(fixtureSprints))).toContain("Rolled back");
        expect(names(await tx.select(fixtureSprints))).not.toContain("Product 1");
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(names(await marie.select(fixtureSprints))).not.toContain("Rolled back");
  });

  it("refuses columns the table does not have", async () => {
    const lune = kitDb(ids.lune, ids.product, "organization");
    await expect(lune.select(fixtureSprints, { where: { nope: 1 } as never })).rejects.toThrow(
      "Table fixture_sprints has no column nope.",
    );
    await expect(
      lune.update(fixtureSprints, { name: "Product 1" }, { createdAt: new Date() } as never),
    ).rejects.toThrow("column createdAt cannot be written here");
    expect(await lune.get(fixtureSprints, "not-a-uuid")).toBeUndefined();
  });
});
