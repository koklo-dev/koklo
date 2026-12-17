import { describe, expect, it } from "vitest";
import {
  defineTable,
  holdsNoPersonData,
  isPersonColumnName,
  type KitDatabase,
  KitManifestError,
  manifestIssues,
  type PrivacyContext,
  person,
  tablePrivacy,
  text,
  validateModules,
} from "../src/index.ts";
import { moduleOf } from "./helpers.ts";

/** GDPR export and erasure (KO-027): every module says what it holds about a person. */

const notes = defineTable("notes_items", { title: text(), userId: text() });
const sprints = defineTable("notes_sprints", {
  name: text(),
  ownerId: person().optional(),
  reviewerEmail: text().optional(),
});

describe("person columns (KO-027)", () => {
  it("finds them by mark or by name, deterministically", () => {
    expect(notes.personColumns).toEqual(["user_id"]);
    expect(sprints.personColumns).toEqual(["owner_id", "reviewer_email"]);
    for (const name of ["user_id", "email", "owner_user_id", "contact_email"]) {
      expect(isPersonColumnName(name)).toBe(true);
    }
    for (const name of ["users", "user", "emails_sent", "user_idx", "title"]) {
      expect(isPersonColumnName(name)).toBe(false);
    }
  });
});

describe("startup check (KO-027)", () => {
  const notesModule = (privacy?: typeof holdsNoPersonData) =>
    moduleOf("notes", {
      tables: [notes],
      migrations: "migrations",
      ...(privacy ? { privacy } : {}),
    });

  it("refuses a module whose table has a user_id column and no privacy handler, and names the module", () => {
    expect(() => validateModules([notesModule()])).toThrow(KitManifestError);
    expect(manifestIssues([notesModule()])).toEqual([
      "Module notes has no privacy handler, but its table notes_items holds person data (user_id): add privacy: { exportPerson, erasePerson, exportOrganization } to defineModule (KO-027).",
    ]);
  });

  it("accepts it with privacy handlers, and a module without person data without them", () => {
    expect(manifestIssues([notesModule(holdsNoPersonData)])).toEqual([]);
    expect(manifestIssues([moduleOf("plain")])).toEqual([]);
  });

  it("refuses privacy handlers that are not functions", () => {
    const broken = moduleOf("notes", { privacy: { exportPerson: 1 } as never });
    expect(manifestIssues([broken]).join("\n")).toContain("Module notes: privacy");
  });
});

type Call = readonly [string, string, unknown, unknown?];

function recordingContext(rows: Record<string, unknown>[]): {
  ctx: PrivacyContext;
  calls: Call[];
} {
  const calls: Call[] = [];
  const db = {
    select: async (table: { name: string }, query?: { where?: unknown }) => {
      calls.push(["select", table.name, query?.where]);
      return rows;
    },
    update: async (table: { name: string }, where: unknown, changes: unknown) => {
      calls.push(["update", table.name, where, changes]);
      return [];
    },
  } as unknown as KitDatabase;
  const noop = () => undefined;
  return {
    ctx: {
      organizationId: "org-1",
      db,
      log: { debug: noop, info: noop, warn: noop, error: noop },
    },
    calls,
  };
}

describe("tablePrivacy (KO-027)", () => {
  const lea = { userId: "lea", email: "lea@example.com", name: "Léa" };

  it("erases authorship by setting person columns to null, with the right value for each", async () => {
    const { ctx, calls } = recordingContext([]);
    await tablePrivacy([sprints]).erasePerson({ person: lea, ctx });
    expect(calls).toEqual([
      ["update", "notes_sprints", { ownerId: "lea" }, { ownerId: null }],
      ["update", "notes_sprints", { reviewerEmail: "lea@example.com" }, { reviewerEmail: null }],
    ]);
  });

  it("exports the rows that name the person once, and every row for the organization", async () => {
    const { ctx } = recordingContext([{ id: "a", name: "Sprint 1" }]);
    expect(await tablePrivacy([sprints]).exportPerson({ person: lea, ctx })).toEqual({
      notes_sprints: [{ id: "a", name: "Sprint 1" }],
    });
    expect(await tablePrivacy([sprints]).exportOrganization({ ctx })).toEqual({
      notes_sprints: [{ id: "a", name: "Sprint 1" }],
    });
  });

  it("refuses a required person column, which it could not erase", () => {
    expect(() => tablePrivacy([notes])).toThrow("person column user_id must be optional()");
  });
});
