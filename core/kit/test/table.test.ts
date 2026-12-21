import { describe, expect, expectTypeOf, it } from "vitest";
import {
  date,
  defineTable,
  integer,
  json,
  KitManifestError,
  manifestIssues,
  type NewRowOf,
  person,
  type RowOf,
  tablePrivacy,
  text,
  timestamp,
  uuid,
} from "../src/index.ts";
import { moduleOf } from "./helpers.ts";

const sprints = defineTable(
  "tickets_sprints",
  {
    name: text(),
    startsOn: date(),
    goal: text().optional(),
    points: integer().default(0),
    ownerId: person().optional(),
    settings: json<{ wip: number }>().optional(),
  },
  { indexes: [{ columns: ["startsOn"] }] },
);

const labels = defineTable("tickets_labels", { name: text().unique() }, { scope: "organization" });

describe("defineTable (KO-008)", () => {
  it("adds id, organization_id, space_id and the timestamps around the module's columns", () => {
    expect(sprints.allColumns.map((col) => col.name)).toEqual([
      "id",
      "organization_id",
      "space_id",
      "name",
      "starts_on",
      "goal",
      "points",
      "owner_id",
      "settings",
      "created_at",
      "updated_at",
    ]);
    expect(sprints.scope).toBe("space");
    expect(sprints.indexes).toEqual([
      { columns: ["organizationId", "spaceId"], unique: false },
      { columns: ["startsOn"], unique: false },
    ]);
  });

  it("leaves space_id out only for organization-wide data, declared as such", () => {
    expect(labels.allColumns.map((col) => col.name)).toEqual([
      "id",
      "organization_id",
      "name",
      "created_at",
      "updated_at",
    ]);
  });

  it("exposes the columns that hold person data (KO-027)", () => {
    expect(sprints.personColumns).toEqual(["owner_id"]);
    expect(labels.personColumns).toEqual([]);
    const contacts = defineTable("crm_contacts", { email: text().person() });
    expect(contacts.personColumns).toEqual(["email"]);
  });

  it("lists the columns the database restricts to some values, and refuses an unknown column", () => {
    const notes = defineTable(
      "crm_notes",
      { side: text() },
      { checks: [{ column: "side", oneOf: ["client", "team"] }] },
    );
    expect(notes.checks).toEqual([{ column: "side", oneOf: ["client", "team"] }]);
    expect(labels.checks).toEqual([]);
    expect(() =>
      defineTable(
        "crm_notes",
        { side: text() },
        { checks: [{ column: "nope" as "side", oneOf: [] }] },
      ),
    ).toThrow(/check column nope/);
  });

  it("refuses a malformed table right away", () => {
    expect(() => defineTable("Tickets-Sprints", {})).toThrow(KitManifestError);
    expect(() => defineTable("tickets_sprints", { spaceId: uuid() })).toThrow(
      "column spaceId is added by defineTable",
    );
    expect(() => defineTable("tickets_sprints", { start_on: date() })).toThrow("must be camelCase");
    expect(() =>
      defineTable(
        "tickets_sprints",
        { name: text() },
        { indexes: [{ columns: ["nope" as "name"] }] },
      ),
    ).toThrow("index column nope does not exist");
    expect(() => text().defaultNow.call(text() as never)).toThrow("timestamp");
  });

  it("refuses at startup a table whose name does not start with the module id", () => {
    const tickets = moduleOf("tickets", {
      tables: [sprints, defineTable("sprints", {})],
      migrations: "migrations",
      privacy: tablePrivacy([sprints]),
    });
    expect(manifestIssues([tickets])).toEqual(["Table sprints must start with tickets_."]);
  });

  it("asks a module with tables for its migrations folder", () => {
    expect(
      manifestIssues([
        moduleOf("tickets", { tables: [sprints], privacy: tablePrivacy([sprints]) }),
      ]),
    ).toEqual([
      'Module tickets declares tables: it must give its migrations folder, migrations: new URL("./src/db/migrations/", import.meta.url).',
    ]);
  });

  it("types rows and inserts from the columns", () => {
    expectTypeOf<RowOf<typeof sprints>>().toEqualTypeOf<{
      id: string;
      organizationId: string;
      createdAt: Date;
      updatedAt: Date;
      spaceId: string;
      name: string;
      startsOn: string;
      goal: string | null;
      points: number;
      ownerId: string | null;
      settings: { wip: number } | null;
    }>();
    expectTypeOf<RowOf<typeof labels>>().not.toHaveProperty("spaceId");
    expectTypeOf<NewRowOf<typeof sprints>>().toHaveProperty("name");
    const minimal: NewRowOf<typeof sprints> = { name: "Sprint 1", startsOn: "2026-02-03" };
    expect(minimal.name).toBe("Sprint 1");
    const at = timestamp().defaultNow();
    expect(at.spec.default).toEqual({ kind: "now" });
  });
});
