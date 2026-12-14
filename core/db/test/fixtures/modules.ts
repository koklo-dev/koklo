/**
 * Test-only modules (KO-008): they exercise module tables and migrations without shipping a product module. Their
 * migrations were written by `generateModuleMigration`, except the broken one, written by hand to miss `space_id`.
 */
import {
  boolean,
  date,
  defineModule,
  defineTable,
  integer,
  person,
  tablePrivacy,
  text,
  uuid,
} from "@koklo/kit";

export const fixtureSprints = defineTable(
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

export const fixtureLabels = defineTable(
  "fixture_labels",
  { name: text() },
  { scope: "organization", indexes: [{ columns: ["organizationId", "name"], unique: true }] },
);

const base = { color: "#3b82f6", spaces: ["product"], operations: [] };

export const fixtureModule = defineModule({
  ...base,
  id: "fixture",
  name: "Fixture",
  permissions: ["fixture.read", "fixture.write"],
  tables: [fixtureSprints, fixtureLabels],
  migrations: new URL("./fixture/migrations/", import.meta.url),
  privacy: tablePrivacy([fixtureSprints]),
});

/** Points to `fixture_sprints`: its migration only works once the fixture module's has run. */
export const fixtureChildNotes = defineTable("fixture_child_notes", {
  sprintId: uuid().references(() => fixtureSprints),
  body: text(),
});

export const fixtureChildModule = defineModule({
  ...base,
  id: "fixture-child",
  name: "Fixture child",
  permissions: ["fixture-child.read"],
  tables: [fixtureChildNotes],
  migrations: new URL("./fixture-child/migrations/", import.meta.url),
  requires: ["fixture"],
});

/** Declares a space table, but its migration forgot `space_id`. */
export const brokenModule = defineModule({
  ...base,
  id: "broken",
  name: "Broken",
  permissions: ["broken.read"],
  tables: [defineTable("broken_items", { name: text() })],
  migrations: new URL("./broken/migrations/", import.meta.url),
});
