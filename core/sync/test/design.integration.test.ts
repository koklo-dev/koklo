import { type Database, specChanges, specEntities } from "@koklo/db";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { defaultCodecs } from "../src/codecs.ts";
import { syncProject } from "../src/sync.ts";
import { MemoryGit } from "../src/testing/memory-git.ts";
import { writeEntity } from "../src/write.ts";
import { alice, createProject, freshDatabase } from "./helpers.ts";

/** KO-701: the Design spec is synced only while `design` is previewed, and moves the repository to format 4. */
let db: Database;
let pool: pg.Pool;
let projectId: string;

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase());
  projectId = await createProject(db);
});

afterAll(async () => {
  await pool?.end();
});

const codecs = defaultCodecs();
const SYSTEM = "spec/design/system.yaml";
const MANIFEST = "spec/koklo.project.yaml";
const manifest = (format: number) =>
  `projet: demo\norganisation: acme\nspec_version: ${format}\nextends: []\nrepos: []\n`;

const typeface = {
  font: "Inter",
  fallback: "",
  weight: 400,
  sizes: { desktop: 15 },
  lineHeight: 1.5,
};
const system = {
  revision: 1,
  state: "proposed",
  proposed: { by: "koklo", at: "2027-02-03T08:12:00.000Z" },
  colors: [{ name: "Prune", value: "#4A2545", usage: "Boutons" }],
  typography: { titles: typeface, text: typeface },
  components: [],
  why: [],
};
const screen = (id: string) => ({
  id,
  title: "Accueil du salon",
  purpose: "",
  journey: null,
  features: [],
  states: [],
  data: [],
  notes: {},
  state: "to_draw",
});

const sync = (git: MemoryGit, design: boolean) =>
  syncProject({ db, codecs, git, design, versioned: true }, projectId);

describe("the Design spec in git (KO-701)", () => {
  it.each([
    [false, 0],
    [true, 1],
  ])("design previewed: %s reads %i element from a pushed system.yaml", async (design, count) => {
    const git = new MemoryGit();
    git.push({ [SYSTEM]: codecs.get("design.system").emit(system) });
    await sync(git, design);
    const rows = await db.select().from(specEntities);
    expect(rows).toHaveLength(count);
    if (design) expect(rows[0]).toMatchObject({ kind: "design.system", key: "system" });
  });

  it("holds the changes while design is off, then writes them and moves the manifest to format 4", async () => {
    const git = new MemoryGit();
    git.push({ [MANIFEST]: manifest(3) });
    await sync(git, false);
    await writeEntity(db, codecs, {
      projectId,
      kind: "design.system",
      author: alice,
      op: "create",
      data: system,
    });
    await sync(git, false);
    expect(git.files().has(SYSTEM)).toBe(false);
    expect(git.files().get(MANIFEST)).toBe(manifest(3));
    const design = () => db.select().from(specChanges).where(eq(specChanges.kind, "design.system"));
    expect((await design()).map((change) => change.sync)).toEqual(["pending"]);
    await sync(git, true);
    expect(git.files().get(SYSTEM)).toContain("line_height: 1.5");
    expect(git.files().get(MANIFEST)).toBe(manifest(4));
    expect((await design()).map((change) => change.sync)).toEqual(["committed"]);
  });

  it("leaves a format 1 or 2 manifest to the earlier moves", async () => {
    const git = new MemoryGit();
    git.push({ [MANIFEST]: manifest(1) });
    await sync(git, true);
    await writeEntity(db, codecs, {
      projectId,
      kind: "design.screen",
      author: alice,
      op: "create",
      data: screen("S-01"),
    });
    await sync(git, true);
    expect(git.files().get(MANIFEST)).toBe(manifest(1));
    expect(git.files().has("spec/design/screens/S-01.yaml")).toBe(true);
  });

  it("reads a legacy S-01.json screen and moves it to S-01.yaml at the next commit", async () => {
    const git = new MemoryGit();
    git.push({
      [MANIFEST]: manifest(3),
      "spec/design/screens/S-01.json": JSON.stringify({
        id: "S-01",
        features: ["F-001"],
        roles: [],
        arbre: { composant: "Page" },
        etats: ["vide"],
      }),
    });
    await sync(git, true);
    await sync(git, true);
    const files = git.files();
    expect(files.has("spec/design/screens/S-01.json")).toBe(false);
    expect(files.get("spec/design/screens/S-01.yaml")).toContain("- F-001");
    expect(files.get(MANIFEST)).toBe(manifest(4));
    const [row] = await db.select().from(specEntities).where(eq(specEntities.key, "S-01"));
    expect(row?.path).toBe("design/screens/S-01.yaml");
  });

  it("leaves a legacy journey alone and reads one of the Design spec", async () => {
    const git = new MemoryGit();
    git.push({
      "spec/design/flows/P-ancien.yaml":
        "id: P-ancien\ntitre: x\nacteur: y\ndepart: {libelle: z}\n",
      "spec/design/flows/P-reserver.yaml":
        "id: P-reserver\ntitle: Réserver\ndescription: ''\nposition: 1\nscreens: [S-01]\n",
      "spec/design/flows/P-autre.yaml":
        "id: P-reserver\ntitle: Réserver\ndescription: ''\nposition: 1\nscreens: []\n",
    });
    await sync(git, true);
    const rows = await db.select().from(specEntities);
    expect(rows.map((row) => row.key)).toEqual(["P-reserver"]);
  });

  it("moves a format 4 repository to format 5 with its first mockup, without changing anything else (KO-802)", async () => {
    const git = new MemoryGit();
    const screenFile = codecs.get("design.screen").emit(screen("S-05"));
    git.push({ [MANIFEST]: manifest(4), "spec/design/screens/S-05.yaml": screenFile });
    await sync(git, true);
    await writeEntity(db, codecs, {
      projectId,
      kind: "design.system",
      author: alice,
      op: "create",
      data: system,
    });
    await sync(git, true);
    // A change of the Design that is no mockup leaves the repository in format 4.
    expect(git.files().get(MANIFEST)).toBe(manifest(4));
    const before = new Map(git.files());
    await writeEntity(db, codecs, {
      projectId,
      kind: "mockups.mockup",
      author: alice,
      op: "create",
      data: {
        screen: "S-05",
        revision: 1,
        supports: ["phone"],
        drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
        at: "2027-02-05T09:30:00.000Z",
      },
    });
    await writeEntity(db, codecs, {
      projectId,
      kind: "mockups.document",
      author: alice,
      op: "create",
      data: { screen: "S-05", support: "phone", html: '<p data-k="title">Vos coordonnées</p>\n' },
    });
    await sync(git, true);
    const files = git.files();
    expect(files.get(MANIFEST)).toBe(manifest(5));
    expect(files.get("spec/design/mockups/S-05.yaml")).toContain("drawn_by:");
    expect(files.get("spec/design/mockups/S-05/phone.html")).toBe(
      '<p data-k="title">Vos coordonnées</p>\n',
    );
    // Nothing else moved: every other file is what format 4 held.
    for (const [path, content] of before) {
      if (path !== MANIFEST) expect(files.get(path), path).toBe(content);
    }
  });

  it("moves a format 3 repository through 4 to 5 in the commit that holds the first mockup (KO-802)", async () => {
    const git = new MemoryGit();
    git.push({ [MANIFEST]: manifest(3) });
    await sync(git, true);
    await writeEntity(db, codecs, {
      projectId,
      kind: "mockups.document",
      author: alice,
      op: "create",
      data: { screen: "S-05", support: "desktop", html: "<p>Bonjour</p>" },
    });
    await sync(git, true);
    expect(git.files().get(MANIFEST)).toBe(manifest(5));
  });
});
