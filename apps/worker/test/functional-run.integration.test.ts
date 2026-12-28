import {
  coreAgentMessages,
  coreNotifications,
  coreRoleGrants,
  coreSpaceModules,
  coreSpaces,
  createAccess,
  createDatabase,
  createKitDatabase,
  createPool,
  type Database,
  members,
  organizations,
  pgAiUsageMeter,
  projects,
  runMigrations,
  specEntities,
  users,
} from "@koklo/db";
import type { LlmProvider, LlmRequest } from "@koklo/domain";
import { functionalRuns, type ProposalJob } from "@koklo/functional";
import { createAccessPolicy } from "@koklo/kit";
import { KOKLO_PROPOSAL_ANSWERS, SimulatedLlm } from "@koklo/llm/testing";
import { defaultCodecs, writeSpec } from "@koklo/sync";
import { asc, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type FunctionalRunDeps, runFunctionalJob } from "../src/functional-run.ts";
import { installedModules } from "../src/modules.ts";

/** KO-405: a proposal run on Postgres with the simulated AI: what is written, what stays, what the person is told. */
const BASE = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/koklo_test";
const URL_OF = (name: string) => BASE.replace(/\/[^/?]+(\?|$)/, `/${name}$1`);

let pool: ReturnType<typeof createPool>;
let db: Database;
let projectId: string;
let spaceId: string;
let synced = 0;

beforeAll(async () => {
  const admin = createPool(URL_OF("postgres"));
  const { rowCount } = await admin.query(
    "select 1 from pg_database where datname = 'koklo_test_worker_functional'",
  );
  if (!rowCount) await admin.query("create database koklo_test_worker_functional");
  await admin.end();
  pool = createPool(URL_OF("koklo_test_worker_functional"));
  db = createDatabase(pool);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  await runMigrations(db, installedModules);
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  synced = 0;
  await db.execute(sql`truncate organizations, users cascade`);
  await db.insert(organizations).values({ id: "org", name: "Atelier", slug: "atelier" });
  await db
    .insert(users)
    .values({ id: "awa", name: "Awa", email: "awa@example.com", emailVerified: true });
  await db.insert(members).values({ id: "m", organizationId: "org", userId: "awa", role: "owner" });
  const [space] = await db
    .insert(coreSpaces)
    .values({ organizationId: "org", template: "product" })
    .returning();
  spaceId = space!.id;
  await db
    .insert(coreSpaceModules)
    .values({ organizationId: "org", spaceId, moduleId: "functional" });
  await db.insert(coreRoleGrants).values({
    organizationId: "org",
    userId: "awa",
    scope: "organization",
    scopeId: "org",
    role: "owner",
  });
  const [project] = await db
    .insert(projects)
    .values({
      organizationId: "org",
      spaceId,
      name: "Portail",
      repoOwner: "atelier",
      repoName: "portail",
    })
    .returning();
  projectId = project!.id;
  await writeSpec(
    db,
    { codecs: defaultCodecs(), requestSync: async () => undefined },
    { actor: { kind: "person", userId: "awa" } },
    projectId,
    {
      op: "create",
      kind: "idea-version",
      data: {
        number: 1,
        publishedAt: new Date().toISOString(),
        pages: [{ id: "besoin", version: 1, contentMd: "Réserver en ligne au salon." }],
      },
    },
  );
});

const kitDb = () =>
  createKitDatabase(db, { organizationId: "org", spaceId, spaces: "organization" });

async function queued(values: Record<string, unknown> = {}): Promise<ProposalJob> {
  const row = await kitDb().insert(functionalRuns, {
    projectId,
    userId: "awa",
    mode: "essential",
    status: "queued",
    instruction: "",
    ideaVersion: 1,
    locale: "fr",
    contentLocale: "fr",
    ...values,
  } as never);
  return { runId: row.id, organizationId: "org", spaceId };
}

const simulated = new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS);

const depsOf = (llm: LlmProvider = simulated): FunctionalRunDeps => ({
  db,
  access: createAccess(db, createAccessPolicy({ modules: installedModules })),
  codecs: defaultCodecs(),
  requestSync: async () => {
    synced += 1;
  },
  llm,
  cipher: null,
  budget: {
    meter: { spent: async () => 0, record: async () => undefined } as never,
    capMicroUsd: undefined,
  },
});

/** The simulated AI, with something done before each call's answer. */
const hooked = (hook: (request: LlmRequest, call: number) => Promise<void>): LlmProvider => {
  let calls = 0;
  return {
    id: simulated.id,
    stream: (request) => simulated.stream(request),
    complete: async (request) => {
      calls += 1;
      await hook(request, calls);
      return simulated.complete(request);
    },
  };
};

const featuresOf = async () =>
  (await db.select().from(specEntities))
    .filter((row) => row.kind === "functional.feature")
    .map((row) => row.data as Record<string, unknown>);
const groupsOf = async () =>
  (await db.select().from(specEntities)).filter((row) => row.kind === "functional.group");
const runOf = async (job: ProposalJob) => kitDb().get(functionalRuns, job.runId);
const notices = async () => db.select().from(coreNotifications);
const messages = async () =>
  db.select().from(coreAgentMessages).orderBy(asc(coreAgentMessages.seq));

describe("a run of Koklo's proposal (KO-405)", () => {
  it("writes the groups one by one, every feature to review, then tells the person", async () => {
    const seen: number[] = [];
    const job = await queued();
    const outcome = await runFunctionalJob(
      depsOf(
        hooked(async (_request, call) => {
          if (call > 1) seen.push((await groupsOf()).length);
        }),
      ),
      job,
    );
    expect(outcome).toMatchObject({ kind: "done", groups: 6 });
    // Each group is there before the next one is asked for.
    expect(seen).toEqual([0, 1, 2, 3, 4, 5]);
    const features = await featuresOf();
    expect(features.length).toBeGreaterThan(6);
    for (const feature of features) {
      expect(feature).toMatchObject({
        proposedBy: "koklo",
        toReview: true,
        source: { version: 1 },
      });
      // Koklo says why it proposes each one (KO-503).
      expect(feature.proposedWhy).toEqual(expect.any(String));
    }
    expect(
      features.find((feature) => feature.title === "Payer un acompte en réservant"),
    ).toMatchObject({
      proposedWhy: expect.stringContaining("« Un rendez-vous sur cinq n’est pas honoré. »"),
    });
    expect(synced).toBe(6);
    expect((await runOf(job))?.status).toBe("done");
    expect(await notices()).toMatchObject([
      { userId: "awa", app: "functional", messageKey: "functional.notification.ready" },
    ]);
    const said = await messages();
    expect(said.map((message) => message.role)).toEqual(["user", "assistant"]);
    expect(said[1]?.content).toContain("6 groupes");
    expect(said[1]?.content).toContain("la liste d’attente");
    expect(said[1]?.parts).toContainEqual({
      type: "data-functional-next",
      data: { runId: job.runId },
    });
  });

  it("keeps what is written when stopped, writes no other group and says nothing", async () => {
    const job = await queued();
    const outcome = await runFunctionalJob(
      depsOf(
        // Stopped while Koklo writes the third group.
        hooked(async (_request, call) => {
          if (call === 4) {
            await kitDb().update(functionalRuns, { id: job.runId }, { status: "stopped" });
          }
        }),
      ),
      job,
    );
    expect(outcome).toEqual({ kind: "stopped" });
    expect(await groupsOf()).toHaveLength(2);
    expect(await notices()).toEqual([]);
    expect(await messages()).toEqual([]);
  });

  it("keeps the written groups when the provider fails, and finishes them on a retry", async () => {
    const job = await queued();
    const outcome = await runFunctionalJob(
      depsOf(
        hooked(async (_request, call) => {
          if (call === 4) throw new Error("The provider is down");
        }),
      ),
      job,
    );
    expect(outcome).toMatchObject({ kind: "failed", errorKey: "functional.run.errorProvider" });
    expect(await groupsOf()).toHaveLength(2);
    expect(await runOf(job)).toMatchObject({
      status: "failed",
      errorKey: "functional.run.errorProvider",
    });
    expect(await notices()).toMatchObject([{ messageKey: "functional.notification.failed" }]);
    const written = (await featuresOf()).length;

    await kitDb().update(functionalRuns, { id: job.runId }, { status: "queued" });
    expect(await runFunctionalJob(depsOf(), job)).toMatchObject({ kind: "done", groups: 6 });
    expect(await groupsOf()).toHaveLength(6);
    const features = await featuresOf();
    expect(features.length).toBeGreaterThan(written);
    expect(new Set(features.map((feature) => feature.title)).size).toBe(features.length);
  });

  it("asks its questions first, writes nothing, then proposes with the answers", async () => {
    const job = await queued({ mode: "questions" });
    expect(await runFunctionalJob(depsOf(), job)).toMatchObject({ kind: "asking" });
    expect(await groupsOf()).toEqual([]);
    expect((await runOf(job))?.questions).toHaveLength(2);
    expect((await messages())[1]?.parts).toContainEqual(
      expect.objectContaining({ type: "data-functional-questions" }),
    );
    expect(await notices()).toMatchObject([{ messageKey: "functional.notification.questions" }]);

    await kitDb().update(
      functionalRuns,
      { id: job.runId },
      { status: "queued", answers: ["Oui, un acompte.", ""] },
    );
    let data = "";
    await runFunctionalJob(
      depsOf(
        hooked(async (request) => {
          data = JSON.stringify(request.prompt);
        }),
      ),
      job,
    );
    expect(data).toContain("Oui, un acompte.");
    expect(await groupsOf()).toHaveLength(6);
    // One conversation: the answers carry it on.
    expect(new Set((await messages()).map((message) => message.conversationId)).size).toBe(1);
  });

  it("adds only what is missing when it goes further", async () => {
    await runFunctionalJob(depsOf(), await queued());
    const count = (await featuresOf()).length;
    const job = await queued({ mode: "further", leftOut: ["la liste d’attente"] });
    expect(await runFunctionalJob(depsOf(), job)).toMatchObject({ kind: "done", groups: 2 });
    expect((await featuresOf()).length).toBe(count + 2);
  });

  it("writes nothing for a person who left the organization", async () => {
    const job = await queued();
    await db.delete(members);
    expect(await runFunctionalJob(depsOf(), job)).toMatchObject({ kind: "failed" });
    expect(await groupsOf()).toEqual([]);
  });

  it("fails the run of a person who may no longer write the project", async () => {
    const job = await queued();
    await db.update(coreRoleGrants).set({ role: "client" });
    expect(await runFunctionalJob(depsOf(), job)).toMatchObject({
      kind: "failed",
      errorKey: "functional.run.errorNoAccess",
    });
    expect(await runOf(job)).toMatchObject({
      status: "failed",
      errorKey: "functional.run.errorNoAccess",
    });
    expect(await groupsOf()).toEqual([]);
  });

  it("writes no feature twice when two copies of the job run at once", async () => {
    const job = await queued();
    // Both copies are inside their first call before either goes on.
    let waiting = 0;
    let release: () => void = () => undefined;
    const both = new Promise<void>((resolve) => {
      release = resolve;
    });
    const together = () =>
      hooked(async (_request, call) => {
        if (call !== 1) return;
        waiting += 1;
        if (waiting === 2) release();
        await both;
      });
    await Promise.all([
      runFunctionalJob(depsOf(together()), job),
      runFunctionalJob(depsOf(together()), job),
    ]);
    const features = await featuresOf();
    expect(new Set(features.map((feature) => feature.title)).size).toBe(features.length);
    expect(await groupsOf()).toHaveLength(6);
    expect((await runOf(job))?.status).toBe("done");
  });

  it("asks for no more once the job is given up, and leaves the run to be carried on", async () => {
    const job = await queued();
    const given = new AbortController();
    let calls = 0;
    const llm = hooked(async (_request, call) => {
      calls = call;
      if (call === 2) given.abort();
    });
    expect(await runFunctionalJob(depsOf(llm), job, given.signal)).toEqual({ kind: "stopped" });
    expect(calls).toBe(2);
    expect((await runOf(job))?.status).toBe("writing");
    expect(await runFunctionalJob(depsOf(), job)).toMatchObject({ kind: "done", groups: 6 });
  });

  it("reports a worker without an encryption key as a configuration error", async () => {
    const job = await queued();
    const { llm: _, ...rest } = depsOf();
    const real = { ...rest, budget: { meter: pgAiUsageMeter(db), capMicroUsd: undefined } };
    expect(await runFunctionalJob(real, job)).toMatchObject({
      kind: "failed",
      errorKey: "functional.run.errorConfiguration",
    });
  });
});
