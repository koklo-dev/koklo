import { type Database, users } from "@koklo/db";
import type { KitSpecChange } from "@koklo/kit";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { defaultCodecs } from "../src/codecs.ts";
import { readSpec, readSpecVersions, writeSpec } from "../src/kit-spec.ts";
import { createProject, freshDatabase } from "./helpers.ts";

/** `ctx.spec` as the API and the worker give it (KO-405): the same checks, the same refusals. */
let db: Database;
let pool: pg.Pool;
let projectId: string;
let asked: string[] = [];

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  projectId = await createProject(db);
  await db.insert(users).values({ id: "awa", name: "Awa", email: "awa@example.com" });
  asked = [];
});

afterAll(async () => {
  await pool?.end();
});

const write = (change: KitSpecChange, userId = "awa") =>
  writeSpec(
    db,
    {
      codecs: defaultCodecs(),
      requestSync: async (id) => {
        asked.push(id);
      },
    },
    { actor: { kind: "person", userId } },
    projectId,
    change,
  );

const group = {
  op: "create",
  kind: "functional.group",
  data: { id: "rappels", title: "Rappels", description: "", position: 1 },
} as const;
const feature = (plannedFor?: string) =>
  ({
    op: "create",
    kind: "functional.feature",
    data: {
      id: "F-001",
      group: "rappels",
      title: "E-mail",
      summary: "",
      description: "",
      criteria: [],
    },
    ...(plannedFor ? { plannedFor } : {}),
  }) as const;

describe("writing and reading through ctx.spec", () => {
  it("writes an element, asks for the sync and reads it back with its planned version", async () => {
    await write(group);
    expect(await write(feature())).toEqual({ key: "F-001", version: 1 });
    expect(asked).toEqual([projectId, projectId]);
    const [version] = await readSpecVersions(db, projectId);
    expect(version).toMatchObject({ number: "0.1.0", current: true, signed: false });
    expect(await readSpec(db, projectId, "functional.feature")).toMatchObject([
      { key: "F-001", version: 1, plannedFor: "0.1.0" },
    ]);
    expect((await readSpec(db, projectId, "functional.group"))[0]).not.toHaveProperty("plannedFor");
  });

  it("refuses with the Kit's errors: unknown kind, system, older version, taken key, bad data", async () => {
    await write(group);
    const key = (promise: Promise<unknown>) =>
      promise.then(
        () => "written",
        (error: { messageKey?: string; name: string }) => error.messageKey ?? error.name,
      );
    expect(await key(write({ ...group, kind: "nope" }))).toBe("kit.error.unknownKind");
    expect(await key(write(group))).toBe("kit.error.alreadyExists");
    expect(
      await key(
        write({
          op: "update",
          kind: "functional.group",
          key: "rappels",
          baseVersion: 9,
          data: group.data,
        }),
      ),
    ).toBe("kit.error.editedMeanwhile");
    expect(await key(write({ ...group, data: { id: "autre" } }))).toBe("kit.error.invalidEntity");
    expect(await key(write(feature("9.0.0")))).toBe("kit.error.invalidEntity");
    expect(await key(write(group, "nobody"))).toBe("kit.error.notFound");
    await expect(
      writeSpec(
        db,
        { codecs: defaultCodecs(), requestSync: async () => undefined },
        { actor: { kind: "system" } },
        projectId,
        group,
      ),
    ).rejects.toMatchObject({ messageKey: "kit.error.personOnly" });
    await expect(
      write({ op: "delete", kind: "functional.group", key: "absent", baseVersion: 1 }),
    ).rejects.toMatchObject({ messageKey: "kit.error.notFound" });
  });
});
