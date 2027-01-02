import { architecture, SALON_COMPONENTS, SALON_DECISIONS, SALON_FLOWS } from "@koklo/architecture";
import { data } from "@koklo/data";
import {
  coreNotifications,
  coreRoleGrants,
  coreShares,
  coreSpaceModules,
  coreSpaces,
  type Database,
  githubInstallations,
  members,
  organizations,
  projectSync,
  projects,
  specEntities,
  users,
  versionDeliverables,
} from "@koklo/db";
import { design } from "@koklo/design";
import { framing } from "@koklo/framing";
import {
  boolean,
  date,
  defineModule,
  defineSeed,
  defineTable,
  integer,
  person,
  tablePrivacy,
  text,
} from "@koklo/kit";
import { mockups } from "@koklo/mockups";
import { technical } from "@koklo/technical";
import { asc, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createAccess } from "../src/access.ts";
import { accessPolicyOf } from "../src/modules.ts";
import { DEMO_PEOPLE_SEED, DEMO_PROJECT, DEMO_SPACES } from "../src/seed/demo.ts";
import { runSeed, seedRefusal } from "../src/seed/seed.ts";
import { freshDatabase } from "./helpers.ts";

/** The same table as `core/db`'s fixture module, whose migrations it reuses. */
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
  privacy: tablePrivacy([fixtureSprints]),
  seed: defineSeed({
    async run({ db, world }) {
      await db.insert(fixtureSprints, {
        name: "Sprint 1",
        startsOn: "2026-12-07",
        ownerId: world.people.moussa.id,
      });
    },
    states: [
      {
        name: "fixture-closed",
        summary: "Sprint 1 is closed and the client sees sprint 2.",
        async run({ db, world }) {
          await db.update(fixtureSprints, { name: "Sprint 1" }, { closed: true });
          await db.insert(fixtureSprints, {
            name: "Sprint 2",
            startsOn: "2026-12-14",
            spaceId: world.spaces.client,
          });
        },
      },
    ],
  }),
});

let db: Database;
let pool: pg.Pool;

beforeAll(async () => {
  ({ db, pool } = await freshDatabase([fixture, framing, design, mockups]));
});

afterAll(async () => {
  await pool?.end();
});

/** Every row the seed writes, without the timestamps. */
async function snapshot() {
  const strip = <T extends Record<string, unknown>>(rows: T[]) =>
    rows.map(({ createdAt: _c, updatedAt: _u, lastOpenedAt: _o, ...rest }) => rest);
  return {
    users: strip(await db.select().from(users).orderBy(asc(users.id))),
    organizations: strip(await db.select().from(organizations)),
    members: strip(await db.select().from(members).orderBy(asc(members.id))),
    spaces: strip(await db.select().from(coreSpaces).orderBy(asc(coreSpaces.id))),
    spaceModules: strip(
      await db
        .select()
        .from(coreSpaceModules)
        .orderBy(asc(coreSpaceModules.spaceId), asc(coreSpaceModules.moduleId)),
    ),
    grants: strip(await db.select().from(coreRoleGrants).orderBy(asc(coreRoleGrants.userId))).map(
      ({ id: _id, ...rest }) => rest,
    ),
    projects: strip(await db.select().from(projects)),
    sync: strip(await db.select().from(projectSync)),
    shares: strip(await db.select().from(coreShares)).map(({ id: _id, ...rest }) => rest),
    notifications: (
      await db.select().from(coreNotifications).orderBy(asc(coreNotifications.id))
    ).map(({ createdAt: _c, readAt, ...rest }) => ({ ...rest, read: readAt !== null })),
    sprints: (
      await db.execute<{ name: string; closed: boolean; space_id: string }>(
        sql`select name, closed, space_id from fixture_sprints order by name`,
      )
    ).rows,
  };
}

describe("pnpm seed (KO-016)", () => {
  it("builds Atelier Lumière, its people, the Client space and the shared project", async () => {
    const result = await runSeed(db, [fixture]);
    expect(result.steps).toEqual(["fixture:seed"]);
    const data = await snapshot();
    expect(data.organizations).toEqual([
      expect.objectContaining({
        name: "Atelier Lumière",
        slug: "atelier-lumiere",
        defaultLocale: "fr-FR",
        defaultTimeZone: "Africa/Lome",
        logoColor: "#16141f",
      }),
      expect.objectContaining({ name: "Studio Nord", slug: "studio-nord", logoColor: "#0e7490" }),
    ]);
    // ADR 0007's cast: Lomé, Toronto, Lyon; Léa has not confirmed hers yet (KO-022).
    expect(data.users.map((user) => [user.id, user.locale, user.timeZone])).toEqual([
      ["demo-awa", "fr-FR", "Africa/Lome"],
      ["demo-karim", "fr-FR", "Africa/Lome"],
      ["demo-lea", null, null],
      ["demo-marie", "fr-FR", "Europe/Paris"],
      ["demo-moussa", "en-CA", "America/Toronto"],
    ]);
    expect(data.users.map((user) => user.name).sort()).toEqual([
      "Awa Diallo",
      "Karim Haddad",
      "Léa Martin",
      "Marie Lefèvre",
      "Moussa Keita",
    ]);
    expect(data.members.map((member) => [member.userId, member.role])).toEqual([
      ["demo-awa", "owner"],
      ["demo-awa", "dev"],
      ["demo-karim", "dev"],
      ["demo-lea", "designer"],
      ["demo-marie", "client"],
      ["demo-moussa", "dev"],
    ]);
    expect(data.spaces.map((space) => [space.template, space.name, space.leadId])).toEqual([
      ["product", null, "demo-awa"],
      ["client", "Salon Lumière", "demo-awa"],
      ["product", null, null],
    ]);
    expect(data.grants.map((grant) => [grant.userId, grant.scope, grant.role])).toEqual([
      ["demo-awa", "organization", "owner"],
      ["demo-awa", "space", "developer"],
      ["demo-karim", "space", "developer"],
      ["demo-lea", "space", "designer"],
      ["demo-marie", "space", "client"],
      ["demo-moussa", "space", "developer"],
    ]);
    // FinOrg's three projects, and Studio Nord's own (the second row of the organization pick).
    expect(data.projects).toEqual([
      expect.objectContaining({ name: "Portail de réservation", spaceId: DEMO_SPACES.product }),
      expect.objectContaining({ name: "Application fidélité", spaceId: DEMO_SPACES.product }),
      expect.objectContaining({ name: "Site vitrine", spaceId: DEMO_SPACES.product }),
      expect.objectContaining({ name: "Refonte du site", organizationId: "demo-studio-nord" }),
    ]);
    expect(data.shares).toEqual([
      expect.objectContaining({ resourceId: DEMO_PROJECT.id, toSpaceId: DEMO_SPACES.client }),
    ]);
    expect(data.sprints).toEqual([
      { name: "Sprint 1", closed: false, space_id: DEMO_SPACES.product },
    ]);

    // The bell (KO-011): Awa has 3 unread notifications, Marie 1; keys and params only (KO-024).
    const unread = (userId: string) =>
      data.notifications.filter((item) => item.userId === userId && !item.read).length;
    expect(unread(DEMO_PEOPLE_SEED.awa.id)).toBe(3);
    expect(unread(DEMO_PEOPLE_SEED.marie.id)).toBe(1);
    expect(data.notifications[4]).toMatchObject({
      messageKey: "kit.notification.projectShared",
      messageParams: { person: "Awa Diallo", project: "Portail de réservation" },
    });

    // Marie, client of Salon Lumière, sees the booking project through the share.
    const visible = await createAccess(db, accessPolicyOf([])).visibleProjectIds(
      { kind: "person", userId: DEMO_PEOPLE_SEED.marie.id },
      "demo-atelier-lumiere",
    );
    expect([...visible]).toEqual([DEMO_PROJECT.id]);
  });

  it("holds an expired GitHub installation with the GitHub app, and none without it (KO-105)", async () => {
    const expired = async () => ({
      installations: (await db.select().from(githubInstallations)).map((row) => row.tokenExpiredAt),
      bell: (await db.select().from(coreNotifications)).filter(
        (row) => row.messageKey === "kit.notification.githubExpired",
      ),
    });
    await runSeed(db, [fixture]);
    const withApp = await expired();
    expect(withApp.installations).toEqual([expect.any(Date)]);
    expect(withApp.bell).toHaveLength(1);
    vi.stubEnv("GIT_MODE", "local");
    try {
      await runSeed(db, [fixture]);
      expect(await expired()).toEqual({ installations: [], bell: [] });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("is idempotent: seeding again resets and gives the same data", async () => {
    await runSeed(db, [fixture]);
    const first = await snapshot();
    await db.insert(users).values({ id: "stray", name: "Stray", email: "stray@example.com" });
    await runSeed(db, [fixture]);
    expect(await snapshot()).toEqual(first);
  });

  it("builds a module's named state on top of default, and default resets it", async () => {
    const closed = await runSeed(db, [fixture], "fixture-closed");
    expect(closed.steps).toEqual(["fixture:seed", "fixture:fixture-closed"]);
    expect((await snapshot()).sprints).toEqual([
      { name: "Sprint 1", closed: true, space_id: DEMO_SPACES.product },
      { name: "Sprint 2", closed: false, space_id: DEMO_SPACES.client },
    ]);
    await runSeed(db, [fixture], "default");
    expect((await snapshot()).sprints).toEqual([
      { name: "Sprint 1", closed: false, space_id: DEMO_SPACES.product },
    ]);
  });

  it("writes the Design of board FinDesign through writeEntity for design-overview (KO-701)", async () => {
    const result = await runSeed(db, [fixture, framing, design], "design-overview");
    expect(result.steps).toContain("design:design-overview");
    const rows = await db
      .select({ kind: specEntities.kind, key: specEntities.key, path: specEntities.path })
      .from(specEntities)
      .where(sql`${specEntities.kind} like 'design.%'`)
      .orderBy(asc(specEntities.kind), asc(specEntities.key));
    expect(rows.filter((row) => row.kind === "design.screen")).toHaveLength(14);
    expect(rows.filter((row) => row.kind !== "design.screen")).toEqual([
      { kind: "design.journey", key: "P-apres", path: "design/flows/P-apres.yaml" },
      { kind: "design.journey", key: "P-resa", path: "design/flows/P-resa.yaml" },
      { kind: "design.journey", key: "P-salon", path: "design/flows/P-salon.yaml" },
      { kind: "design.screen-list", key: "list", path: "design/screens.yaml" },
      { kind: "design.supports", key: "supports", path: "design/supports.yaml" },
      { kind: "design.system", key: "system", path: "design/system.yaml" },
    ]);
    await runSeed(db, [fixture, framing, design]);
    const left = await db
      .select({ key: specEntities.key })
      .from(specEntities)
      .where(sql`${specEntities.kind} like 'design.%'`);
    expect(left).toEqual([]);
  });

  it("stores S-05's mockup on phone and desktop for mockups-relire (KO-802)", async () => {
    const result = await runSeed(db, [fixture, framing, design, mockups], "mockups-relire");
    expect(result.steps).toEqual(
      expect.arrayContaining(["design:design-overview", "mockups:mockups-relire"]),
    );
    const rows = await db
      .select({ kind: specEntities.kind, key: specEntities.key, path: specEntities.path })
      .from(specEntities)
      .where(sql`${specEntities.kind} like 'mockups.%'`)
      .orderBy(asc(specEntities.kind), asc(specEntities.key));
    expect(rows).toEqual([
      { kind: "mockups.document", key: "S-05/desktop", path: "design/mockups/S-05/desktop.html" },
      { kind: "mockups.document", key: "S-05/phone", path: "design/mockups/S-05/phone.html" },
      { kind: "mockups.mockup", key: "S-05", path: "design/mockups/S-05.yaml" },
    ]);
  });

  it("writes the salon's data model for data-fige, frozen for v0.1.0 with its summary (KO-1304, KO-1307)", async () => {
    const result = await runSeed(db, [fixture, framing, data], "data-fige");
    expect(result.steps).toContain("data:data-fige");
    const rows = await db
      .select({ kind: specEntities.kind, key: specEntities.key, path: specEntities.path })
      .from(specEntities)
      .where(sql`${specEntities.kind} like 'data.%'`)
      .orderBy(asc(specEntities.kind), asc(specEntities.key));
    expect(rows.filter((row) => row.kind === "data.table").map((row) => row.path)).toEqual([
      "data/tables/acomptes.yaml",
      "data/tables/categories.yaml",
      "data/tables/clientes.yaml",
      "data/tables/consentements.yaml",
      "data/tables/creneaux.yaml",
      "data/tables/employees.yaml",
      "data/tables/fermetures.yaml",
      "data/tables/horaires.yaml",
      "data/tables/prestations.yaml",
      "data/tables/rappels_sms.yaml",
      "data/tables/remboursements.yaml",
      "data/tables/rendez_vous.yaml",
    ]);
    expect(rows.filter((row) => row.kind !== "data.table")).toEqual([
      { kind: "data.group", key: "groups", path: "data/groups.yaml" },
      { kind: "data.sample", key: "charge", path: "data/samples/charge.yaml" },
      { kind: "data.sample", key: "demo", path: "data/samples/demo.yaml" },
      { kind: "data.sample", key: "limites", path: "data/samples/limites.yaml" },
      // Koklo's summary for Marie (KO-1307, board FinMarieDonnees).
      { kind: "data.summary", key: "summary", path: "data/summary.yaml" },
    ]);
    const frozen = await db
      .select({ deliverable: versionDeliverables.deliverable, state: versionDeliverables.state })
      .from(versionDeliverables);
    expect(frozen).toEqual([{ deliverable: "data", state: "frozen" }]);
  });

  it("writes the salon's technique for technical-fige, frozen for v0.1.0 with Marie's summary (KO-1308, KO-1309)", async () => {
    const result = await runSeed(db, [fixture, framing, technical], "technical-fige");
    expect(result.steps).toContain("technical:technical-fige");
    const rows = await db
      .select({ kind: specEntities.kind, path: specEntities.path })
      .from(specEntities)
      .where(sql`${specEntities.kind} like 'technical.%'`)
      .orderBy(asc(specEntities.path));
    expect(rows.map((row) => row.path)).toEqual([
      // The API's 8 operations in 4 zones (KO-1309, boards FinTechniqueApi and FinTechniqueOperation).
      "api/endpoints/acompte.create.yaml",
      "api/endpoints/agenda.get.yaml",
      "api/endpoints/cre.list.yaml",
      "api/endpoints/horaires.set.yaml",
      "api/endpoints/rdv.cancel.yaml",
      "api/endpoints/rdv.create.yaml",
      "api/endpoints/rdv.get.yaml",
      "api/endpoints/stripe.hook.yaml",
      "nfr/NFR-001.yaml",
      "nfr/NFR-002.yaml",
      "nfr/NFR-003.yaml",
      "nfr/NFR-004.yaml",
      "nfr/NFR-005.yaml",
      "nfr/NFR-006.yaml",
      "tech/environments/dev.yaml",
      "tech/environments/prod.yaml",
      "tech/environments/recette.yaml",
      "tech/groups.yaml",
      "tech/stack/api.yaml",
      "tech/stack/base.yaml",
      "tech/stack/hebergement.yaml",
      "tech/stack/paiement.yaml",
      "tech/stack/reservation.yaml",
      "tech/stack/salon.yaml",
      "tech/stack/sms.yaml",
      "tech/stack/taches.yaml",
      "tech/summary.yaml",
    ]);
    const frozen = await db
      .select({ deliverable: versionDeliverables.deliverable, state: versionDeliverables.state })
      .from(versionDeliverables);
    expect(frozen).toEqual([{ deliverable: "technical", state: "frozen" }]);
  });

  it("writes the salon's architecture for architecture-fige, frozen for v0.1.0 with Marie's summary (KO-1310)", async () => {
    const result = await runSeed(db, [fixture, framing, architecture], "architecture-fige");
    expect(result.steps).toContain("architecture:architecture-fige");
    const rows = await db
      .select({ kind: specEntities.kind, path: specEntities.path })
      .from(specEntities)
      .where(sql`${specEntities.kind} like 'architecture.%'`)
      .orderBy(asc(specEntities.path));
    expect(rows.map((row) => row.path)).toEqual([
      ...SALON_DECISIONS.map((decision) => `architecture/adr/${decision.id}.md`),
      ...SALON_COMPONENTS.map((component) => `architecture/components/${component.id}.yaml`).sort(),
      ...SALON_FLOWS.map((flow) => `architecture/flows/${flow.id}.yaml`).sort(),
      "architecture/groups.yaml",
      "architecture/summary.yaml",
    ]);
    const frozen = await db
      .select({ deliverable: versionDeliverables.deliverable, state: versionDeliverables.state })
      .from(versionDeliverables);
    expect(frozen).toEqual([{ deliverable: "architecture", state: "frozen" }]);
  });

  it("keeps S-04 validated by Marie for mockups-marie-valide, and Léa's drawing for mockups-en-cours (KO-811)", async () => {
    const valid = await runSeed(db, [fixture, framing, design, mockups], "mockups-marie-valide");
    expect(valid.steps).toEqual(
      expect.arrayContaining(["design:design-marie-ecran-valide", "mockups:mockups-marie-valide"]),
    );
    const screen = await db.execute<{ state: string }>(
      sql`select data->>'state' as state from spec_entities
        where kind = 'design.screen' and key = 'S-04' and deleted_at is null`,
    );
    expect(screen.rows).toEqual([{ state: "validated" }]);
    const mockup = await db.execute<{ revision: string; validated: string }>(
      sql`select data->'validated'->>'revision' as revision, data->'validated'->>'supports' as validated
        from spec_entities where kind = 'mockups.mockup' and key = 'S-04'`,
    );
    expect(mockup.rows).toEqual([{ revision: "3", validated: '["phone", "desktop"]' }]);

    const drawing = await runSeed(db, [fixture, framing, design, mockups], "mockups-en-cours");
    expect(drawing.steps).toEqual(
      expect.arrayContaining(["design:design-overview", "mockups:mockups-en-cours"]),
    );
    const sessions = await db.execute<{ screen: string; state: string; agent_name: string }>(
      sql`select screen, state, agent_name from mockups_drawings`,
    );
    expect(sessions.rows).toEqual([
      { screen: "S-05", state: "running", agent_name: "Claude Code · poste de Léa" },
    ]);
  });

  it("plans the screens by version for design-v2 (KO-708): v0.1.0 signed, S-15 and a change of S-14 in v0.2.0", async () => {
    const result = await runSeed(db, [fixture, framing, design], "design-v2");
    expect(result.steps).toContain("design:design-v2");
    const versions = await db.execute<{ number: string; state: string }>(
      sql`select major || '.' || minor || '.' || patch as number, state from project_versions
        where project_id = (select project_id from spec_entities where kind = 'design.screen' limit 1)
        order by major, minor, patch`,
    );
    expect(versions.rows).toEqual([
      { number: "0.1.0", state: "construction" },
      { number: "0.2.0", state: "framing" },
      { number: "0.3.0", state: "ideas" },
    ]);
    const planned = await db.execute<{ key: string; number: string }>(
      sql`select e.key, v.major || '.' || v.minor || '.' || v.patch as number from spec_entities e
        join project_versions v on v.id = e.planned_version_id
        where e.kind = 'design.screen' and e.deleted_at is null order by e.key`,
    );
    expect(planned.rows).toHaveLength(15);
    expect(planned.rows.filter((row) => row.number === "0.2.0").map((row) => row.key)).toEqual([
      "S-15",
    ]);
    const evolutions = await db.execute<{ key: string }>(
      sql`select e.key from spec_evolutions x join spec_entities e on e.id = x.entity_id`,
    );
    expect(evolutions.rows).toEqual([{ key: "S-14" }]);
  });

  it("writes Marie's screens of board FinMarieEcrans for design-marie-ecrans (KO-710): v0.1.0's 14, the list validated", async () => {
    const result = await runSeed(db, [fixture, framing, design], "design-marie-ecrans");
    expect(result.steps).toContain("design:design-marie-ecrans");
    const planned = await db.execute<{ key: string; number: string }>(
      sql`select e.key, v.major || '.' || v.minor || '.' || v.patch as number from spec_entities e
        join project_versions v on v.id = e.planned_version_id
        where e.kind = 'design.screen' and e.deleted_at is null order by e.key`,
    );
    expect(planned.rows.filter((row) => row.number === "0.1.0")).toHaveLength(14);
    const [list] = (
      await db
        .select({ data: specEntities.data })
        .from(specEntities)
        .where(sql`${specEntities.kind} = 'design.screen-list'`)
    ).map((item) => item.data as Record<string, unknown>);
    expect(list).toMatchObject({ state: "validated" });
  });

  it("fills S-04's sheet for design-fiche (KO-709), written through writeEntity with its texts and components", async () => {
    const result = await runSeed(db, [fixture, framing, design], "design-fiche");
    expect(result.steps).toContain("design:design-fiche");
    const [row] = (
      await db
        .select({ data: specEntities.data })
        .from(specEntities)
        .where(sql`${specEntities.kind} = 'design.screen' and ${specEntities.key} = 'S-04'`)
    ).map((item) => item.data as Record<string, unknown>);
    expect(row).toMatchObject({ state: "with_client", features: ["F-004", "F-005", "F-006"] });
    expect(row?.texts).toHaveLength(9);
    expect(row?.components).toContain("Liste déroulante");
  });

  it("empty leaves no data, and an unknown state changes nothing", async () => {
    await runSeed(db, [fixture]);
    await expect(runSeed(db, [fixture], "nope")).rejects.toThrow("Unknown seed state nope");
    expect((await snapshot()).users).toHaveLength(5);
    const empty = await runSeed(db, [fixture], "empty");
    expect(empty.world).toBeUndefined();
    const data = await snapshot();
    expect([data.users, data.organizations, data.projects, data.sprints]).toEqual([[], [], [], []]);
  });

  it("a failing module seed leaves the database as it was", async () => {
    await runSeed(db, [fixture]);
    const before = await snapshot();
    const failing = defineModule({
      ...fixture,
      seed: defineSeed({
        async run() {
          throw new Error("module seed failed");
        },
      }),
    });
    await expect(runSeed(db, [failing])).rejects.toThrow("module seed failed");
    expect(await snapshot()).toEqual(before);
  });
});

describe("seed guard", () => {
  it("refuses in production and staging, allows development and tests", () => {
    expect(seedRefusal({})).toBeUndefined();
    expect(seedRefusal({ APP_ENV: "development" })).toBeUndefined();
    expect(seedRefusal({ APP_ENV: "test", NODE_ENV: "test" })).toBeUndefined();
    expect(seedRefusal({ NODE_ENV: "production" })).toBe("NODE_ENV is production");
    expect(seedRefusal({ APP_ENV: "production" })).toBe("APP_ENV is production");
    expect(seedRefusal({ APP_ENV: "staging" })).toBe("APP_ENV is staging");
  });
});
