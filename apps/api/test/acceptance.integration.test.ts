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
import { framingMessages } from "@koklo/framing";
import { functionalMessages } from "@koklo/functional";
import { productSpace } from "@koklo/kit";
import { ticketsMessages } from "@koklo/tickets";
import { versionsMessages } from "@koklo/versions";
import { and, eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/**
 * KO-1002: Koklo proposes the campaign of the built v0.1.0 from what Marie signed, the team opens R-1 over Postgres, the
 * version reads en recette and Marie is told; a second opening is refused.
 */
let db: Database;
let pool: pg.Pool;
let projectId: string;
let spaceId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, name, role] of [
    ["awa", "Awa Diallo", "owner"],
    ["lea", "Léa Martin", "designer"],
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
    previewModules: [
      "framing",
      "functional",
      "review",
      "versions",
      "design",
      "tickets",
      "acceptance",
    ],
    messages: [
      functionalMessages,
      framingMessages,
      versionsMessages,
      ticketsMessages,
      acceptanceMessages,
    ],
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
  /** GitHub calling `/webhooks/github`, signed with the App's secret (KO-1011). */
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
  return { h, call, ok, github };
}

const WEBHOOK_SECRET = "webhook-secret-for-tests";

/** v0.1.0 signed through the real path (KO-605) with two features, then built: its one ticket done. */
async function built(ok: ReturnType<typeof instance>["ok"]) {
  const { group } = await ok("functional.createGroup", { title: "Rappels" });
  await ok("functional.createFeature", {
    group: group.id,
    title: "Recevoir un rappel par SMS",
    criteria: ["La veille à 18 h.", "Un message clair."],
    plannedFor: "0.1.0",
  });
  await ok("functional.createFeature", {
    group: group.id,
    title: "Annuler depuis le rappel",
    criteria: ["Un lien dans le SMS."],
    plannedFor: "0.1.0",
  });
  await ok("framing.freeze", { deliverable: "functional" });
  await ok("versions.submit", { note: "" });
  await ok("functional.validateGroup", { group: group.id }, "marie");
  await ok("versions.approve", {}, "marie");
  await ok("versions.markBuilding", { version: "0.1.0" });
  await db.execute(sql`
    insert into tickets_tickets (organization_id, space_id, project_id, number, title, version, sprint, feature_ids, state)
    values ('org-a', ${spaceId}, ${projectId}, 101, 'Envoyer le rappel', '0.1.0', 1, '["F-001"]', 'done')`);
}

const FORM = {
  versionId: "0.1.0",
  environment: { name: "Recette", url: "https://recette.portail.fr", note: "" },
  repository: "atelier/portail",
  commit: "a3f9c21",
  endsOn: "2099-03-04",
};

describe("the campaign R-1 over Postgres (KO-1002)", () => {
  it("proposes from the signed spec, opens R-1, moves v0.1.0 to acceptance and tells Marie, once", async () => {
    const { ok, call, h } = instance();
    await built(ok);
    const proposed = await ok("acceptance.proposeCampaign", { versionId: "0.1.0" });
    // No AI in these tests: one trial for the group, from its first feature.
    expect(proposed).toEqual({ version: "0.1.0", scenarios: 3, trials: 1, naming: "rules" });
    const read = await ok("acceptance.proposal", { versionId: "0.1.0" });
    expect(read).toMatchObject({
      built: true,
      nextKey: "R-1",
      proposal: { scenarios: 3, trials: [{ key: "E-01", title: "Recevoir un rappel par SMS" }] },
      defaults: { repository: "atelier/portail" },
    });
    expect((await call("acceptance.open", FORM, "lea")).status).toBe(403);
    expect((await call("acceptance.open", FORM, "marie")).status).toBe(403);

    const opened = await ok("acceptance.open", FORM);
    expect(opened).toMatchObject({ campaign: "R-1", commit: "a3f9c21", scenarios: 3, trials: 1 });
    const [v1] = await db
      .select({ state: projectVersions.state })
      .from(projectVersions)
      .where(and(eq(projectVersions.projectId, projectId), eq(projectVersions.minor, 1)));
    expect(v1?.state).toBe("acceptance");
    const told = await db
      .select()
      .from(coreNotifications)
      .where(eq(coreNotifications.messageKey, "acceptance.notice.ready"));
    expect(told.map((row) => row.userId)).toEqual(["marie"]);
    expect(h.mail.map((mail) => mail.to)).toContain("marie@example.com");
    const overview = await ok("acceptance.overview", {});
    expect(overview).toMatchObject({
      version: { number: "0.1.0", state: "acceptance" },
      campaign: { key: "R-1", commit: "a3f9c21" },
      groups: [{ title: "Rappels", passed: 0, total: 4 }],
    });

    const again = await call("acceptance.open", FORM);
    expect(again.status).toBe(409);
    expect(await ok("versions.markAcceptance", { version: "0.1.0" })).toEqual({
      version: "0.1.0",
      state: "acceptance",
      changed: false,
    });
  });

  it("refuses the campaign while a ticket is open, and versions.markAcceptance before the construction", async () => {
    const { ok, call } = instance();
    await built(ok);
    await db.execute(sql`
      insert into tickets_tickets (organization_id, space_id, project_id, number, title, version, sprint, feature_ids, state)
      values ('org-a', ${spaceId}, ${projectId}, 102, 'Annuler', '0.1.0', 1, '["F-002"]', 'in_progress')`);
    expect((await call("acceptance.proposeCampaign", { versionId: "0.1.0" })).status).toBe(400);
    await db
      .update(projectVersions)
      .set({ state: "validated" })
      .where(eq(projectVersions.projectId, projectId));
    expect((await call("versions.markAcceptance", { version: "0.1.0" })).status).toBe(400);
    expect((await call("versions.markAcceptance", { version: "0.1.0" }, "lea")).status).toBe(403);
  });
});

describe("the campaign's results over Postgres (KO-1003)", () => {
  it("takes the CI's run on the staging commit, leaves an untested scenario to the team and opens a return", async () => {
    const { ok, call } = instance();
    await built(ok);
    await ok("acceptance.proposeCampaign", { versionId: "0.1.0" });
    await ok("acceptance.open", FORM);
    const run = {
      repository: "atelier/portail",
      commit: "B4E0D12",
      tests: [
        { name: "sends the reminder the day before @TS-001-1", outcome: "passed" },
        { name: "a clear message", outcome: "failed", tags: ["@TS-001-2"] },
      ],
    };
    expect((await call("acceptance.reportRun", run, "lea")).status).toBe(403);
    expect(
      (await call("acceptance.reportRun", { ...run, repository: "someone/else" })).status,
    ).toBe(400);
    const out = await ok("acceptance.reportRun", run);
    expect(out).toMatchObject({
      campaign: "R-1",
      commit: "b4e0d12",
      taken: true,
      scenarios: { passed: 1, failed: 1, toPlay: 1 },
      returnsOpened: 1,
    });
    expect(
      (await call("acceptance.recordResult", { scenario: "TS-001-1", result: "passed" })).status,
    ).toBe(409);
    const recorded = await ok("acceptance.recordResult", {
      scenario: "TS-002-1",
      result: "passed",
    });
    expect(recorded).toMatchObject({ commit: "b4e0d12", returnOpened: false });
    const overview = await ok("acceptance.overview", {});
    expect(overview).toMatchObject({
      campaign: { commit: "b4e0d12" },
      run: { commit: "b4e0d12", total: 2, passed: 1 },
      groups: [{ title: "Rappels", passed: 2, total: 4, playedBy: ["ci", "team", "client"] }],
      returns: { open: 1 },
    });
  });
});

describe("the campaign's pages over Postgres (KO-1004)", () => {
  it("reads a group's checks and a feature's scenarios with the criteria as signed, and finds them", async () => {
    const { ok, call } = instance();
    await built(ok);
    await ok("acceptance.proposeCampaign", { versionId: "0.1.0" });
    await ok("acceptance.open", FORM);
    const overview = await ok("acceptance.overview", {});
    const groupId = overview.groups[0].id;
    const group = await ok("acceptance.group", { group: groupId });
    expect(group).toMatchObject({
      campaign: { key: "R-1", version: "0.1.0" },
      group: { title: "Rappels", passed: 0, total: 4 },
      features: [
        { id: "F-001", title: "Recevoir un rappel par SMS", scenarios: 2 },
        { id: "F-002", title: "Annuler depuis le rappel", scenarios: 1 },
      ],
      trials: [{ key: "E-01", state: "to_do" }],
    });
    const feature = await ok("acceptance.feature", { feature: "F-001" });
    expect(feature.scenarios.map((scenario: Json) => [scenario.id, scenario.text])).toEqual([
      ["TS-001-1", "La veille à 18 h."],
      ["TS-001-2", "Un message clair."],
    ]);
    expect((await call("acceptance.feature", { feature: "F-009" })).status).toBe(404);
    const found = await ok("acceptance.search", { query: "annuler" });
    expect(found.items.map((item: Json) => item.path)).toEqual(["/feature/F-002"]);
  });
});

describe("the acceptance report over Postgres (KO-1009)", () => {
  it("is not ready before Marie played, then goes to her frozen on a3f9c21, and comes back when withdrawn", async () => {
    const { ok, call } = instance();
    await built(ok);
    await ok("acceptance.proposeCampaign", { versionId: "0.1.0" });
    await ok("acceptance.open", FORM);
    const waiting = await ok("acceptance.report", {});
    expect(waiting).toMatchObject({
      ready: false,
      content: { project: "Portail", commit: "a3f9c21" },
    });
    const refused = await call("acceptance.sendReport", {});
    expect(refused.status).toBe(400);
    await ok("acceptance.reportRun", {
      repository: "atelier/portail",
      commit: "a3f9c21",
      tests: [{ name: "all of it @TS-001 @TS-002", outcome: "passed" }],
    });
    await ok("acceptance.markWorks", { trial: "E-01" }, "marie");
    await ok("acceptance.writeNotes", {});
    expect((await ok("acceptance.overview", {})).report).toBe("ready");
    expect((await call("acceptance.sendReport", {}, "lea")).status).toBe(403);
    const sent = await ok("acceptance.sendReport", {});
    expect(sent).toMatchObject({ campaign: "R-1", commit: "a3f9c21", notified: 1 });
    expect(sent.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    const told = await db
      .select()
      .from(coreNotifications)
      .where(eq(coreNotifications.userId, "marie"));
    expect(told.map((row) => row.messageKey)).toContain("acceptance.notice.reportReady");
    expect((await ok("acceptance.trials", {}, "marie")).campaign.state).toBe("sent");
    expect((await call("acceptance.markWorks", { trial: "E-01" }, "marie")).status).toBe(409);
    expect((await call("acceptance.sendReport", {})).status).toBe(409);
    expect(await ok("acceptance.withdrawReport", {})).toEqual({
      campaign: "R-1",
      commit: "a3f9c21",
    });
    expect((await ok("acceptance.overview", {})).campaign.state).toBe("open");
  });
});

describe("Marie signs the acceptance report over Postgres (KO-1010)", () => {
  it("signs it on a3f9c21: the campaign signed, v0.1.0 accepted on that commit, the team told", async () => {
    const { ok, call } = instance();
    await built(ok);
    await ok("acceptance.proposeCampaign", { versionId: "0.1.0" });
    await ok("acceptance.open", FORM);
    await ok("acceptance.reportRun", {
      repository: "atelier/portail",
      commit: "a3f9c21",
      tests: [{ name: "all of it @TS-001 @TS-002", outcome: "passed" }],
    });
    await ok("acceptance.markWorks", { trial: "E-01" }, "marie");
    await ok("acceptance.writeNotes", {});
    expect((await ok("acceptance.clientReport", {}, "marie")).report).toBeNull();
    await ok("acceptance.sendReport", {});
    const read = await ok("acceptance.clientReport", {}, "marie");
    expect(read).toMatchObject({ canSign: true, report: { campaign: "R-1", signature: null } });
    const asked = { fingerprint: read.report.fingerprint, decision: "accepted" };
    // Awa may not sign for her; a changed report is refused.
    expect((await call("acceptance.sign", asked, "awa")).status).toBe(403);
    expect(
      (await call("acceptance.sign", { ...asked, fingerprint: "0".repeat(64) }, "marie")).status,
    ).toBe(409);
    expect(await ok("acceptance.sign", asked, "marie")).toMatchObject({
      campaign: "R-1",
      decision: "accepted",
      commit: "a3f9c21",
      next: null,
    });
    const [version] = await db
      .select({ at: projectVersions.acceptedAt, commit: projectVersions.acceptedCommit })
      .from(projectVersions)
      .where(eq(projectVersions.projectId, projectId));
    expect(version).toMatchObject({ at: expect.any(Date), commit: "a3f9c21" });
    // Asked again with the same commit, nothing changes.
    expect(
      await ok("versions.markAccepted", { version: "0.1.0", commit: "A3F9C21" }, "marie"),
    ).toMatchObject({ commit: "a3f9c21", changed: false });
    expect((await ok("acceptance.overview", {})).report).toBe("signed");
    // The badges read it (KO-1012): "recette signée" for the team, "bientôt en ligne" for her.
    expect((await ok("versions.list", {})).versions[0]).toMatchObject({
      number: "0.1.0",
      accepted: true,
    });
    expect((await ok("acceptance.clientWindow", {}, "marie")).campaign).toMatchObject({
      state: "signed",
      played: 1,
    });
    const told = await db
      .select()
      .from(coreNotifications)
      .where(eq(coreNotifications.userId, "awa"));
    expect(told.map((row) => row.messageKey)).toContain("acceptance.notice.signed");
    expect((await call("acceptance.sign", asked, "marie")).status).toBe(409);
  });
});

describe("the release pull request's koklo/version over Postgres (KO-1011)", () => {
  const ACCEPTED = `a3f9c21${"0".repeat(33)}`;
  const LATER = `b7e0d14${"1".repeat(33)}`;
  const pullRequest = (action: string, head: string, base = "main") => ({
    action,
    number: 12,
    pull_request: {
      number: 12,
      state: "open",
      merged: false,
      title: "chore(main): release 0.1.0",
      body: "",
      user: { login: "release-please[bot]", type: "Bot" },
      head: { ref: "release-please--branches--main", sha: head },
      base: { ref: base },
    },
    repository: {
      id: 9001,
      full_name: "atelier/portail",
      name: "portail",
      owner: { login: "atelier" },
      default_branch: "main",
    },
    installation: { id: 4242 },
  });

  it("is running on R-1's commit, green once Marie signed it, red on a commit pushed after", async () => {
    const { ok, h, github } = instance();
    await built(ok);
    await ok("acceptance.proposeCampaign", { versionId: "0.1.0" });
    await ok("acceptance.open", { ...FORM, commit: ACCEPTED });
    expect(h.checks.map((check) => [check.sha, check.name, check.state])).toEqual([
      [ACCEPTED, "koklo/version", "in_progress"],
    ]);
    expect(h.checks[0]).toMatchObject({ projectId, repository: "atelier/portail" });
    // Not linked to the GitHub App: the report page says the check cannot be published.
    expect((await ok("acceptance.report", {})).checkPublished).toBe(false);
    await db.update(projects).set({ installationId: 4242 }).where(eq(projects.id, projectId));
    expect((await ok("acceptance.report", {})).checkPublished).toBe(true);
    await ok("acceptance.reportRun", {
      repository: "atelier/portail",
      commit: ACCEPTED,
      tests: [{ name: "all of it @TS-001 @TS-002", outcome: "passed" }],
    });
    await ok("acceptance.markWorks", { trial: "E-01" }, "marie");
    await ok("acceptance.writeNotes", {});
    await ok("acceptance.sendReport", {});
    const read = await ok("acceptance.clientReport", {}, "marie");
    h.checks.length = 0;
    await ok(
      "acceptance.sign",
      { fingerprint: read.report.fingerprint, decision: "accepted" },
      "marie",
    );
    expect(h.checks).toEqual([
      expect.objectContaining({
        sha: ACCEPTED,
        state: "success",
        summary: {
          key: "acceptance.check.signed",
          params: expect.objectContaining({ signer: "Marie Lefèvre", version: "0.1.0" }),
        },
      }),
    ]);
    h.checks.length = 0;
    // release-please's pull request: a new head is red, naming the accepted commit; back on it, green again.
    expect(await github("pull_request", pullRequest("synchronize", LATER))).toBe(204);
    expect(await github("pull_request", pullRequest("opened", LATER, "develop"))).toBe(204);
    expect(await github("pull_request", pullRequest("edited", LATER))).toBe(204);
    expect(await github("pull_request", pullRequest("reopened", ACCEPTED))).toBe(204);
    expect(h.checks.map((check) => [check.sha, check.state, check.summary.params])).toEqual([
      [LATER, "failure", { accepted: "yes", commit: "a3f9c21" }],
      [ACCEPTED, "success", expect.objectContaining({ signer: "Marie Lefèvre" })],
    ]);
  });
});
