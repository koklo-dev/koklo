import { type Database, specChanges, specEntities, users } from "@koklo/db";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { defaultCodecs } from "../src/codecs.ts";
import { readSpecFile } from "../src/kit-spec.ts";
import { syncProject } from "../src/sync.ts";
import { MemoryGit } from "../src/testing/memory-git.ts";
import { writeEntity } from "../src/write.ts";
import { alice, createProject, freshDatabase } from "./helpers.ts";

/** KO-1301: the deliverables' files are synced only while their module is on, and move the repository to format 6. */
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
const MANIFEST = "spec/koklo.project.yaml";
const manifest = (format: number) =>
  `projet: demo\norganisation: acme\nspec_version: ${format}\nextends: []\nrepos: []\n`;
const TABLE = "spec/data/tables/creneaux.yaml";

const table = {
  id: "creneaux",
  group: "reservations",
  title: "Créneaux",
  role: "Les plages ouvertes à la réservation.",
  fields: [
    { name: "id", type: "uuid", primary: true, required: true, personal: false },
    { name: "debut", type: "timestamp", required: true, personal: false },
  ],
  relations: [],
};

const sync = (git: MemoryGit, modules: readonly string[]) =>
  syncProject({ db, codecs, git, modules, versioned: true }, projectId);

const writeTable = () =>
  writeEntity(db, codecs, {
    projectId,
    kind: "data.table",
    author: alice,
    op: "create",
    data: table,
  });

describe("the deliverables in git (KO-1301)", () => {
  it("moves a format 5 repository to format 6 with its first table, and nothing else moves", async () => {
    const git = new MemoryGit();
    git.push({
      [MANIFEST]: manifest(5),
      "spec/design/screens/S-05.yaml": "id: S-05\n",
      "spec/README.md": "# Demo\n",
    });
    await sync(git, ["design", "data"]);
    const before = new Map(git.files());
    await writeTable();
    await sync(git, ["design", "data"]);
    const files = git.files();
    expect(files.get(MANIFEST)).toBe(manifest(6));
    expect(files.get(TABLE)).toContain("title: Créneaux");
    for (const [path, content] of before) {
      if (path !== MANIFEST) expect(files.get(path), path).toBe(content);
    }
    expect(files.size).toBe(before.size + 1);
  });

  it("takes a format 3 repository to 6 in the commit that holds its first table", async () => {
    const git = new MemoryGit();
    git.push({ [MANIFEST]: manifest(3) });
    await sync(git, ["data"]);
    await writeTable();
    await sync(git, ["data"]);
    expect(git.files().get(MANIFEST)).toBe(manifest(6));
  });

  it("neither reads nor writes data/ while data is off", async () => {
    const git = new MemoryGit();
    git.push({ [MANIFEST]: manifest(5), [TABLE]: codecs.get("data.table").emit(table) });
    await sync(git, ["design"]);
    expect(await db.select().from(specEntities)).toHaveLength(0);

    await writeEntity(db, codecs, {
      projectId,
      kind: "data.sample",
      author: alice,
      op: "create",
      data: { id: "salon", title: "Salon de démo" },
    });
    await sync(git, ["design"]);
    expect(git.files().has("spec/data/samples/salon.yaml")).toBe(false);
    expect(git.files().get(MANIFEST)).toBe(manifest(5));
    const held = await db.select().from(specChanges).where(eq(specChanges.kind, "data.sample"));
    expect(held.map((change) => change.sync)).toEqual(["pending"]);

    await sync(git, ["design", "data"]);
    expect(git.files().has("spec/data/samples/salon.yaml")).toBe(true);
    expect(git.files().get(MANIFEST)).toBe(manifest(6));
  });

  it("reads a legacy French table and rewrites it in English at the next commit", async () => {
    const git = new MemoryGit();
    const legacy = [
      "id: T-rendez-vous",
      "nom: Rendez-vous",
      "description: Un créneau réservé par une cliente.",
      "zone: Réservations",
      "champs:",
      "  - nom: id",
      "    type: uuid",
      "    cle: primaire",
      "  - nom: creneau_id",
      "    type: ref(T-creneaux)",
      "    contraintes: Obligatoire",
      "relations:",
      "  - vers: T-creneaux",
      "    cardinalite: n → 1",
      "",
    ].join("\n");
    git.push({ [MANIFEST]: manifest(5), "spec/data/tables/rendez-vous.yaml": legacy });
    await sync(git, ["data"]);
    await sync(git, ["data"]);
    const file = git.files().get("spec/data/tables/rendez-vous.yaml");
    expect(file).toContain("title: Rendez-vous");
    expect(file).toContain("reference: creneaux");
    expect(file).not.toContain("champs");
    expect(git.files().get(MANIFEST)).toBe(manifest(6));
    const [row] = await db.select().from(specEntities).where(eq(specEntities.kind, "data.table"));
    expect(row).toMatchObject({ key: "rendez-vous", path: "data/tables/rendez-vous.yaml" });
    expect(row?.data).toMatchObject({ group: "reservations", title: "Rendez-vous" });
  });

  it("leaves a legacy file that parses in neither format", async () => {
    const git = new MemoryGit();
    const odd = "nom: Vieux\nchamps: trois\n";
    git.push({ [MANIFEST]: manifest(5), "spec/data/tables/vieux.yaml": odd });
    await sync(git, ["data"]);
    await sync(git, ["data"]);
    expect(await db.select().from(specEntities)).toHaveLength(0);
    expect(git.files().get("spec/data/tables/vieux.yaml")).toBe(odd);
    expect(git.files().get(MANIFEST)).toBe(manifest(5));
  });

  it("gives ctx.spec.file the exact file the commit writes", async () => {
    await db.insert(users).values({ id: alice.id, name: alice.name, email: alice.email });
    await writeTable();
    const file = await readSpecFile(db, codecs, projectId, "data.table", "creneaux");
    expect(file?.path).toBe("data/tables/creneaux.yaml");
    const git = new MemoryGit();
    git.push({ [MANIFEST]: manifest(5) });
    await sync(git, ["data"]);
    expect(git.files().get(`spec/${file?.path}`)).toBe(file?.content);
    expect(file?.content).toContain("planned_for: v0.1.0");
    expect(await readSpecFile(db, codecs, projectId, "data.table", "nope")).toBeNull();
    expect(await readSpecFile(db, codecs, projectId, "unknown.kind", "x")).toBeNull();
  });
});
