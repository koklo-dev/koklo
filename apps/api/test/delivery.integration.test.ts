import { createHmac } from "node:crypto";
import { acceptanceMessages } from "@koklo/acceptance";
import {
  coreNotifications,
  coreRoleGrants,
  coreShares,
  type Database,
  projects,
  projectVersions,
} from "@koklo/db";
import { deliveryMessages } from "@koklo/delivery";
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { technicalMessages } from "@koklo/technical";
import { ticketsMessages } from "@koklo/tickets";
import { versionsMessages } from "@koklo/versions";
import { eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { operationDoorsOf } from "../src/app.ts";
import type { Actor } from "../src/deps.ts";
import { sweepDeliveryHealth } from "../src/github-delivery.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * Sprint 11 over Postgres: v0.1.0 signed and accepted by Marie, release-please's pull request merged, the tag's
 * deployment run read from GitHub, the site check answered: v0.1.0 is delivered, Marie and the team are told, and her
 * `Votre site` says it is live. Koklo never deploys: it reads.
 */
let db: Database;
let pool: pg.Pool;
let projectId: string;
let spaceId: string;
const people: Record<string, Actor> = {};

const WEBHOOK_SECRET = "webhook-secret-for-tests";
const REPO = {
  id: 9001,
  full_name: "atelier/portail",
  name: "portail",
  owner: { login: "atelier" },
  default_branch: "main",
};
const ACCEPTED = `a3f9c21${"0".repeat(33)}`;
const PREVIEW = [
  "framing",
  "functional",
  "review",
  "versions",
  "design",
  "tickets",
  "acceptance",
  "technical",
  "delivery",
] as const;
const MESSAGES = [
  functionalMessages,
  framingMessages,
  versionsMessages,
  ticketsMessages,
  acceptanceMessages,
  technicalMessages,
  deliveryMessages,
];

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, name, role] of [
    ["awa", "Awa Diallo", "owner"],
    ["marie", "Marie Lefèvre", "client"],
  ] as const) {
    await seedMember(db, { id, name }, { id: "org-a", role });
    await grantLegacyRole(db, { organizationId: "org-a", userId: id, role });
    people[id] = {
      id,
      name,
      email: `${id}@example.com`,
      image: null,
      organizationId: "org-a",
      role,
    };
  }
  const space = await defaultSpaceOf(db, "org-a", productSpace, "awa");
  spaceId = space.id;
  const [row] = await db
    .insert(projects)
    .values({
      organizationId: "org-a",
      spaceId: space.id,
      name: "Portail",
      repoOwner: "atelier",
      repoName: "portail",
      installationId: 4242,
    })
    .returning();
  projectId = row!.id;
  const [hers] = await db.select().from(coreRoleGrants).where(eq(coreRoleGrants.userId, "marie"));
  await db.insert(coreShares).values({
    organizationId: "org-a",
    resourceKind: "project",
    resourceId: projectId,
    fromSpaceId: space.id,
    toSpaceId: hers!.scopeId,
  });
});

afterAll(async () => {
  await pool?.end();
});

// biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
type Json = Record<string, any>;

function instance() {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules: [...PREVIEW],
    messages: MESSAGES,
    webhookSecret: WEBHOOK_SECRET,
  });
  const call = async (operation: string, input: Json = {}, user = "awa") => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/${operation.replace(".", "/")}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
      body: JSON.stringify({ json: { projectId, ...input } }),
    });
    const body = (await response.json().catch(() => ({}))) as { json?: Json };
    return { status: response.status, json: body.json as Json };
  };
  const ok = async (operation: string, input: Json = {}, user = "awa") => {
    const out = await call(operation, input, user);
    expect(out, `${operation}: ${JSON.stringify(out.json)}`).toMatchObject({ status: 200 });
    return out.json;
  };
  const github = async (event: string, payload: Json) => {
    const body = JSON.stringify(payload);
    const signature = `sha256=${createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex")}`;
    const response = await h.app.request(`${PUBLIC_URL}/webhooks/github`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-github-event": event,
        "x-github-delivery": "0f8fad5b-d9cb-469f-a165-70867728950e",
        "x-hub-signature-256": signature,
      },
      body,
    });
    return response.status;
  };
  const doors = operationDoorsOf(h.deps, {
    authHandler: async () => new Response(null, { status: 204 }),
    authSecret: "unused",
    publicUrl: PUBLIC_URL,
    loginMethods: { github: false, magicLink: true },
    previewModules: [...PREVIEW],
    messages: MESSAGES,
  });
  return { h, call, ok, github, delivery: doors.githubDelivery! };
}

/** v0.1.0 signed, built, tried on R-1 and accepted by Marie on ACCEPTED. */
async function accepted(ok: ReturnType<typeof instance>["ok"], production?: string) {
  const { group } = await ok("functional.createGroup", { title: "Rappels" });
  await ok("functional.createFeature", {
    group: group.id,
    title: "Recevoir un rappel par SMS",
    criteria: ["La veille à 18 h."],
    plannedFor: "0.1.0",
  });
  if (production) {
    // The Technical deliverable names Production, its address, and how it is deployed.
    await ok("technical.createItem", {
      section: "environments",
      data: { title: "Production", address: production, deployment: "Au tag de version" },
    });
  }
  await ok("framing.freeze", { deliverable: "functional" });
  await ok("versions.submit", { note: "" });
  await ok("functional.validateGroup", { group: group.id }, "marie");
  await ok("versions.approve", {}, "marie");
  await ok("versions.markBuilding", { version: "0.1.0" });
  await db.execute(sql`
    insert into tickets_tickets (organization_id, space_id, project_id, number, title, version, sprint, feature_ids, state)
    values ('org-a', ${spaceId}, ${projectId}, 101, 'Envoyer le rappel', '0.1.0', 1, '["F-001"]', 'done')`);
  await ok("acceptance.proposeCampaign", { versionId: "0.1.0" });
  await ok("acceptance.open", {
    versionId: "0.1.0",
    environment: { name: "Recette", url: "https://recette.portail.fr", note: "" },
    repository: "atelier/portail",
    commit: ACCEPTED,
    endsOn: "2099-03-04",
  });
  await ok("acceptance.reportRun", {
    repository: "atelier/portail",
    commit: ACCEPTED,
    tests: [{ name: "all of it @TS-001", outcome: "passed" }],
  });
  await ok("acceptance.markWorks", { trial: "E-01" }, "marie");
  await ok("acceptance.writeNotes", {});
  await ok("acceptance.sendReport", {});
  const read = await ok("acceptance.clientReport", {}, "marie");
  await ok(
    "acceptance.sign",
    { fingerprint: read.report.fingerprint, decision: "accepted" },
    "marie",
  );
}

const releasePull = (merged: boolean) => ({
  action: merged ? "closed" : "opened",
  number: 48,
  pull_request: {
    number: 48,
    state: merged ? "closed" : "open",
    merged,
    title: "chore(main): release 0.1.0",
    html_url: "https://github.com/atelier/portail/pull/48",
    body: "",
    user: { login: "release-please[bot]", type: "Bot" },
    head: { ref: "release-please--branches--main", sha: ACCEPTED },
    base: { ref: "main" },
    merged_by: merged ? { login: "awa-dev" } : null,
    merged_at: merged ? "2027-03-04T09:10:00Z" : null,
    merge_commit_sha: merged ? "c".repeat(40) : null,
    changed_files: 2,
  },
  repository: REPO,
  installation: { id: 4242 },
});

const tagRun = (status: string, conclusion: string | null) => ({
  action: status === "completed" ? "completed" : "in_progress",
  workflow_run: {
    id: 901,
    name: "Deploy",
    path: ".github/workflows/deploy.yml",
    head_branch: "v0.1.0",
    head_sha: "c".repeat(40),
    status,
    conclusion,
    html_url: "https://github.com/atelier/portail/actions/runs/901",
    run_attempt: 1,
    run_started_at: new Date(Date.now() - 180_000).toISOString(),
    updated_at: new Date().toISOString(),
    head_commit: { message: "chore(main): release 0.1.0" },
    triggering_actor: { login: "release-please[bot]" },
  },
  repository: REPO,
  installation: { id: 4242 },
});

describe("a version goes live over Postgres (sprint 11)", () => {
  it("is ready once Marie signed, runs on the tag, and is delivered once its site answers", async () => {
    const { ok, call, github, delivery } = instance();
    await accepted(ok);
    const overview = await ok("delivery.overview", {});
    expect(overview).toMatchObject({
      client: "Marie",
      repository: "atelier/portail",
      source: "default",
      followed: { number: "0.1.0", state: "ready" },
    });
    // Her side reads no agency's delivery, and the agency's reads are not hers.
    expect((await call("delivery.overview", {}, "marie")).status).toBe(403);
    expect(await ok("delivery.clientSite", {}, "marie")).toMatchObject({
      state: "soon",
      version: "0.1.0",
    });
    expect(await github("pull_request", releasePull(false))).toBe(204);
    expect(
      await github("check_run", {
        action: "completed",
        check_run: {
          name: "koklo/version",
          head_sha: ACCEPTED,
          status: "completed",
          conclusion: "success",
          completed_at: "2027-03-03T12:00:00Z",
        },
        repository: REPO,
        installation: { id: 4242 },
      }),
    ).toBe(204);
    expect(
      (await ok("delivery.goLive", { version: "0.1.0" })).steps.map((step: Json) => step.state),
    ).toEqual(["done", "done", "current", "waiting", "waiting", "waiting"]);
    expect(await github("pull_request", releasePull(true))).toBe(204);
    expect(await github("workflow_run", tagRun("in_progress", null))).toBe(204);
    expect((await ok("delivery.overview", {})).followed.state).toBe("running");
    expect(await github("workflow_run", tagRun("completed", "success"))).toBe(204);
    // Koklo's Production has no address: nothing to ask, the version is live as soon as its run succeeded.
    const [version] = await db
      .select({ state: projectVersions.state, at: projectVersions.deliveredAt })
      .from(projectVersions)
      .where(eq(projectVersions.projectId, projectId));
    expect(version).toMatchObject({ state: "delivered", at: expect.any(Date) });
    const live = await ok("delivery.goLive", { version: "0.1.0" });
    expect(live).toMatchObject({
      state: "live",
      pull: { number: 48, mergedBy: "awa-dev", check: "success" },
    });
    const history = await ok("delivery.history", {});
    expect(history.items).toHaveLength(1);
    expect(history.items[0]).toMatchObject({
      version: "0.1.0",
      refKind: "tag",
      mergedBy: "awa-dev",
      state: "succeeded",
    });
    expect(await ok("delivery.clientSite", {}, "marie")).toMatchObject({
      state: "live",
      version: "0.1.0",
    });
    const told = await db.select().from(coreNotifications);
    expect(told.filter((row) => row.userId === "marie").map((row) => row.messageKey)).toContain(
      "delivery.notify.liveClient",
    );
    expect(told.filter((row) => row.userId === "awa").map((row) => row.messageKey)).toContain(
      "delivery.notify.liveTeam",
    );
    // No round of the site check has anything left to ask.
    expect(await sweepDeliveryHealth(delivery)).toBe(0);
  });

  it("checks the site of an address before saying it is live, and says when it stays silent", async () => {
    const { ok, delivery } = instance();
    await accepted(ok, "reserver.salon-lumiere.fr");
    expect((await ok("delivery.overview", {})).source).toBe("technical");
    const reported = await ok("delivery.report", {
      environment: "Production",
      state: "succeeded",
      commit: ACCEPTED,
      ref: "v0.1.0",
      reportId: "other-ci-1",
    });
    expect(reported).toMatchObject({ version: "0.1.0", checking: true });
    const asked: string[] = [];
    const silent = {
      ...delivery,
      health: {
        resolve: async () => ["93.184.216.34"],
        fetch: async (url: string) => (asked.push(url), { status: 503 }),
      },
    };
    expect(await sweepDeliveryHealth(silent)).toBe(0);
    expect(asked).toEqual(["https://reserver.salon-lumiere.fr/"]);
    expect(await sweepDeliveryHealth(silent, Date.now() + 121_000)).toBe(1);
    expect((await ok("delivery.goLive", { version: "0.1.0" })).state).toBe("failed");
    const [version] = await db
      .select({ state: projectVersions.state })
      .from(projectVersions)
      .where(eq(projectVersions.projectId, projectId));
    expect(version?.state).toBe("acceptance");
    const told = await db
      .select()
      .from(coreNotifications)
      .where(eq(coreNotifications.userId, "awa"));
    expect(told.map((row) => row.messageKey)).toContain("delivery.notify.silentTeam");
    // Told again (a new report), it answers this time: live.
    await ok("delivery.report", {
      environment: "Production",
      state: "running",
      commit: ACCEPTED,
      ref: "v0.1.0",
      reportId: "other-ci-2",
    });
    await ok("delivery.report", {
      environment: "Production",
      state: "succeeded",
      commit: ACCEPTED,
      ref: "v0.1.0",
      reportId: "other-ci-2",
    });
    const answers = {
      ...delivery,
      health: { resolve: async () => ["93.184.216.34"], fetch: async () => ({ status: 200 }) },
    };
    expect(await sweepDeliveryHealth(answers)).toBe(1);
    expect((await ok("delivery.goLive", { version: "0.1.0" })).state).toBe("live");
  });
});
