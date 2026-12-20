import { type Database, projects, specEntities } from "@koklo/db";
import { createTranslator, kitMessages, productSpace } from "@koklo/kit";
import { defaultCodecs } from "@koklo/sync";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { operationContext } from "../src/operations/context.ts";
import { defaultSpaceOf } from "../src/spaces.ts";
import { freshDatabase, seedMember } from "./helpers.ts";

/** `ctx.spec.list` as the API builds it (KO-201): the real adapter over Postgres, not the module tests' fake. */

let db: Database;
let pool: pg.Pool;
let first: string;
let second: string;

async function project(name: string, spaceId: string): Promise<string> {
  const [row] = await db
    .insert(projects)
    .values({ organizationId: "lune", spaceId, name, repoOwner: "lune", repoName: name })
    .returning();
  if (!row) throw new Error("project");
  return row.id;
}

const entity = (projectId: string, kind: string, key: string, data: Record<string, unknown>) => ({
  projectId,
  kind,
  key,
  path: `${kind}/${key}.md`,
  data,
});

beforeAll(async () => {
  ({ db, pool } = await freshDatabase());
  await seedMember(db, { id: "awa", name: "Awa" }, { id: "lune", role: "owner" });
  const space = await defaultSpaceOf(db, "lune", productSpace, "awa");
  first = await project("site-salon", space.id);
  second = await project("autre-site", space.id);
  await db
    .insert(specEntities)
    .values([
      entity(first, "idea-page", "pour-qui", { status: "draft" }),
      entity(first, "idea-page", "besoin", { status: "stable" }),
      entity(first, "idea-page", "perimetre", { status: "draft" }),
      entity(first, "feature", "F-001", { title: "Book" }),
      entity(second, "idea-page", "besoin", { status: "empty" }),
    ]);
  await db
    .update(specEntities)
    .set({ deletedAt: new Date(), version: 3 })
    .where(eq(specEntities.key, "perimetre"));
});

afterAll(async () => {
  await pool?.end();
});

function contextOf(
  projectId: string | null,
  entityKinds?: ReadonlySet<string>,
  writes: { inWriteTransaction?: boolean } = {},
) {
  return operationContext(
    "idea.get",
    {
      actor: { kind: "person", userId: "awa" },
      organizationId: "lune",
      spaceId: null,
      projectId,
      locale: "fr-FR",
      timeZone: "Europe/Paris",
    },
    {
      translator: createTranslator([kitMessages]),
      can: async () => true,
      call: () => Promise.reject(new Error("unused")),
      spaces: async () => new Set(),
      ...(entityKinds ? { entityKinds } : {}),
      specWrites: { codecs: defaultCodecs(), requestSync: async () => undefined },
      ...writes,
    },
    db,
  );
}

describe("ctx.spec.list", () => {
  it("gives the live elements of the project's kind, in key order, without the deleted ones", async () => {
    const items = await contextOf(first).spec.list("idea-page");
    expect(items.map((item) => item.key)).toEqual(["besoin", "pour-qui"]);
    expect(items[0]).toEqual({ key: "besoin", version: 1, data: { status: "stable" } });
  });

  it("reads one project and one kind at a time", async () => {
    expect(
      (await contextOf(second).spec.list("idea-page")).map((item) => item.data.status),
    ).toEqual(["empty"]);
    expect((await contextOf(first).spec.list("feature")).map((item) => item.key)).toEqual([
      "F-001",
    ]);
    expect(await contextOf(second).spec.list("feature")).toEqual([]);
  });

  it("refuses a call that is not about a project", async () => {
    await expect(contextOf(null).spec.list("idea-page")).rejects.toThrow(/about a project/);
  });

  it("reads only the kinds the module declares", async () => {
    const ctx = contextOf(first, new Set(["idea-page"]));
    expect(await ctx.spec.list("idea-page")).toHaveLength(2);
    await expect(ctx.spec.list("feature")).rejects.toThrow(/not declared/);
    await expect(contextOf(first, new Set()).spec.list("idea-page")).rejects.toThrow(
      /not declared/,
    );
  });
});

describe("ctx.spec.write", () => {
  const change = {
    op: "create",
    kind: "idea-page",
    data: {
      id: "concurrence",
      title: "Concurrence",
      status: "empty",
      required: false,
      origin: "user",
      updatedAt: "2026-01-01",
      contributors: [],
      contentMd: "",
    },
  } as const;

  it("is refused unless the call is a write operation, inside its transaction", async () => {
    // A read, or the work done before the transaction opens, gets a context without that right.
    await expect(contextOf(first).spec.write(change)).rejects.toThrow(
      /only runs in a write operation/,
    );
    expect(await db.select().from(specEntities).where(eq(specEntities.key, "concurrence"))).toEqual(
      [],
    );
    const ctx = contextOf(first, undefined, { inWriteTransaction: true });
    await expect(ctx.spec.write(change)).resolves.toMatchObject({ key: "concurrence", version: 1 });
  });
});
