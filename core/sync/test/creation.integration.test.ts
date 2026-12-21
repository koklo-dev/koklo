import {
  type Database,
  invitations,
  projectClientInvitations,
  projectCreations,
  projects,
  users,
} from "@koklo/db";
import { eq } from "drizzle-orm";
import type pg from "pg";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { creationStatusOf, ideaFiles, readCreation } from "../src/index.ts";
import { createProject, freshDatabase } from "./helpers.ts";

/** What the new project window reads (KO-106): the steps of a creation, from the project and its creation row. */
let db: Database;
let pool: pg.Pool;
let projectId: string;

beforeEach(async () => {
  ({ db, pool } = await freshDatabase());
  projectId = await createProject(db);
});
afterEach(async () => {
  await pool.end();
});

const row = (patch: Partial<typeof projectCreations.$inferInsert> = {}) =>
  db.insert(projectCreations).values({ projectId, mode: "create", ...patch });

describe("readCreation", () => {
  it("reads a project made before KO-106, with no creation row, as done and linked", async () => {
    const status = await readCreation(db, projectId);
    expect(status?.state).toBe("done");
    expect(status?.mode).toBe("link");
    expect(status?.steps.map((step) => step.id)).toEqual(["project", "repository", "spec"]);
    expect(status?.client).toBeNull();
  });

  it("knows nothing of a project that does not exist", async () => {
    expect(await readCreation(db, "00000000-0000-4000-8000-000000000000")).toBeUndefined();
  });

  it("reads a creation that has just been queued as running, the client's step waiting", async () => {
    await row({ clientName: "Marie", clientEmail: "marie@example.com" });
    const status = await readCreation(db, projectId);
    expect(status?.state).toBe("running");
    expect(status?.steps).toEqual([
      { id: "project", state: "done" },
      { id: "repository", state: "waiting" },
      { id: "spec", state: "waiting" },
      { id: "client", state: "waiting" },
    ]);
    expect(status?.client).toEqual({ name: "Marie", email: "marie@example.com", invited: false });
  });

  it("reports the client's invitation once it was sent to her address, and her step done with the spec even when it was refused (KO-304)", async () => {
    await row({
      repository: "done",
      spec: "done",
      clientName: "Marie",
      clientEmail: "marie@example.com",
    });
    // The invitation was attempted when the project was made: refused, she stays noted and the step is done with a note,
    // it never waits for an invitation that will not come.
    const refused = await readCreation(db, projectId);
    expect(refused?.steps.at(-1)).toEqual({ id: "client", state: "done" });
    expect(refused?.client?.invited).toBe(false);
    const [organization] = await db.select({ id: projects.organizationId }).from(projects);
    await db.insert(users).values({ id: "awa", name: "Awa", email: "awa@example.com" });
    await db.insert(invitations).values({
      id: "inv-1",
      organizationId: organization?.id ?? "",
      email: "Marie@Example.com",
      role: "client",
      status: "pending",
      expiresAt: new Date(Date.now() + 86_400_000),
      inviterId: "awa",
    });
    await db.insert(projectClientInvitations).values({
      invitationId: "inv-1",
      organizationId: organization?.id ?? "",
      projectId,
      name: "Marie",
      company: null,
    });
    const status = await readCreation(db, projectId);
    expect(status?.client?.invited).toBe(true);
    expect(status?.steps.at(-1)).toEqual({ id: "client", state: "done" });
  });

  it("flags the step that failed with a code, and an unknown code as unexpected", async () => {
    await row({ repository: "failed", failure: "unavailable" });
    expect((await readCreation(db, projectId))?.failure).toEqual({
      step: "repository",
      code: "unavailable",
    });
    await db
      .update(projectCreations)
      .set({ repository: "done", spec: "failed", failure: "weird" })
      .where(eq(projectCreations.projectId, projectId));
    const status = await readCreation(db, projectId);
    expect(status?.state).toBe("failed");
    expect(status?.failure).toEqual({ step: "spec", code: "unexpected" });
  });

  it("is done when both steps are, and the idea says whether a sentence was given", async () => {
    await row({ repository: "done", spec: "done" });
    expect((await readCreation(db, projectId))?.idea).toBe(false);
    await db
      .update(projects)
      .set({ description: "  A portal  " })
      .where(eq(projects.id, projectId));
    const status = await readCreation(db, projectId);
    expect(status?.state).toBe("done");
    expect(status?.idea).toBe(true);
  });
});

describe("creationStatusOf", () => {
  it("leaves the client's step out when no client was named", async () => {
    await row({ repository: "running" });
    const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
    const [creation] = await db.select().from(projectCreations);
    if (!project || !creation) throw new Error("rows");
    const status = creationStatusOf(project, creation);
    expect(status.steps.map((step) => step.id)).toEqual(["project", "repository", "spec"]);
    expect(status.steps[1]?.state).toBe("running");
  });
});

describe("ideaFiles", () => {
  const at = new Date("2026-02-02T11:20:00.000Z");

  it("writes the need page and its index from the sentence, as the person wrote it", () => {
    const files = ideaFiles({ sentence: "  Un portail de réservation.  ", author: "awa", at });
    expect(files.map((file) => file.path)).toEqual(["idea/besoin.md", "idea/_index.yaml"]);
    expect(files[0]?.content).toContain("Un portail de réservation.");
    expect(files[0]?.content).toContain("# Le besoin");
    for (const slug of ["besoin", "pour-qui", "objectifs", "perimetre", "concurrence"]) {
      expect(files[1]?.content).toContain(slug);
    }
  });

  it("writes nothing without a sentence", () => {
    expect(ideaFiles({ sentence: null, author: "awa", at })).toEqual([]);
    expect(ideaFiles({ sentence: "   ", author: "awa", at })).toEqual([]);
  });
});
