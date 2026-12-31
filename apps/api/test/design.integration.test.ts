import type { Database } from "@koklo/db";
import {
  coreNotifications,
  coreRoleGrants,
  coreShares,
  coreSpaceModules,
  projects,
  versionDeliverables,
} from "@koklo/db";
import {
  designMessages,
  finDesignCharteEntities,
  finDesignEntities,
  finDesignFrozenEntities,
  finDesignPropositionEntities,
} from "@koklo/design";
import { productSpace } from "@koklo/kit";
import { KOKLO_PROPOSAL_ANSWERS, SimulatedLlm } from "@koklo/llm/testing";
import { defaultCodecs, writeEntity } from "@koklo/sync";
import { and, eq, sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { operationDoorsOf } from "../src/app.ts";
import type { Actor, ApiDeps } from "../src/deps.ts";
import { installedModules } from "../src/modules.ts";
import { defaultSpaceOf, grantLegacyRole } from "../src/spaces.ts";
import { freshDatabase, harness, PUBLIC_URL, seedMember } from "./helpers.ts";

/** KO-701: the Design's reads over Postgres, through the spec the codecs validate, its permission and the preview flag. */
let db: Database;
let pool: pg.Pool;
let projectId: string;
const people: Record<string, Actor> = {};

beforeEach(async () => {
  await pool?.end();
  ({ db, pool } = await freshDatabase(installedModules));
  for (const [id, name, role] of [
    ["awa", "Awa Diallo", "owner"],
    ["moussa", "Moussa Keita", "dev"],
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

type Preview = "framing" | "functional" | "review" | "versions" | "design";

function instance(previewModules: readonly Preview[] = ["framing", "design"]) {
  const h = harness(db, {
    as: (request) => people[request.headers.get("x-test-user") ?? ""],
    previewModules,
  });
  return async (
    user: string,
    operation: string,
    input: Record<string, unknown> = { projectId },
  ) => {
    const response = await h.app.request(`${PUBLIC_URL}/rpc/${operation.replace(".", "/")}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": user, origin: PUBLIC_URL },
      body: JSON.stringify({ json: input }),
    });
    // biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
    const body = (await response.json().catch(() => ({}))) as { json?: any };
    return { status: response.status, json: body.json };
  };
}

/** Board FinDesign's Design, written the way every door writes: `writeEntity` and each kind's codec. */
async function finDesign(entities = finDesignEntities("marie")) {
  const codecs = defaultCodecs();
  const author = { id: "awa", name: "Awa Diallo", email: "awa@example.com" };
  for (const entity of entities) {
    await writeEntity(db, codecs, {
      op: "create",
      kind: entity.kind,
      data: entity.data,
      projectId,
      author,
    });
  }
}

describe("the Design's reads (KO-701)", () => {
  it("says nothing is proposed yet on a new project", async () => {
    const call = instance();
    const { status, json } = await call("awa", "design.overview");
    expect(status).toBe(200);
    expect(json).toMatchObject({ canWrite: true, empty: true, system: null, logo: null });
  });

  it("reads board FinDesign from the spec", async () => {
    await finDesign();
    const call = instance();
    const { json } = await call("moussa", "design.overview");
    expect(json.empty).toBe(false);
    expect(json.client).toBe("Marie");
    expect(json.system.validated.name).toBe("Marie Lefèvre");
    expect(json.screens).toEqual({ total: 14, validated: 3, withClient: 1, toReview: 1 });
    expect(json.journeys.map((line: { count: number }) => line.count)).toEqual([7, 2, 5]);
    expect((await call("awa", "design.system")).json.system.colors).toHaveLength(5);
    expect((await call("awa", "design.supports")).json.supports[0].id).toBe("phone");
    const salon = await call("awa", "design.screens", { projectId, journey: "P-salon" });
    expect(salon.json.screens.map((screen: { id: string }) => screen.id)).toEqual([
      "S-09",
      "S-10",
      "S-11",
      "S-12",
      "S-13",
    ]);
    expect((await call("awa", "design.journeys")).json.journeys[0].title).toBe("Réserver");
  });

  it("keeps the client's logo, and refuses a link in its place", async () => {
    const call = instance();
    const png = "data:image/png;base64,iVBORw0KGgo=";
    expect((await call("moussa", "design.setLogo", { projectId, logo: png })).status).toBe(200);
    expect((await call("awa", "design.overview")).json.logo).toBe(png);
    const link = await call("awa", "design.setLogo", { projectId, logo: "https://x.test/l.png" });
    expect(link.status).toBe(400);
    await call("awa", "design.setLogo", { projectId, logo: null });
    expect((await call("awa", "design.overview")).json.logo).toBeNull();
  });

  it("is the agency's: the client side reads none of it", async () => {
    const call = instance();
    expect((await call("marie", "design.overview")).status).not.toBe(200);
    expect((await call("marie", "design.setLogo", { projectId, logo: null })).status).not.toBe(200);
  });

  it("serves nothing while the instance does not list design", async () => {
    const call = instance(["framing"]);
    expect((await call("awa", "design.overview")).status).toBe(404);
  });
});

/** KO-702: Koklo's proposal of a design system on the three doors, with the simulated AI or without any. */
describe("Koklo's proposal of a design system (KO-702)", () => {
  const session = (door: "screen" | "mcp" | "agent") => ({
    actor:
      door === "screen"
        ? ({ kind: "person", userId: "awa" } as const)
        : ({
            kind: "agent",
            userId: "awa",
            agentId: door === "agent" ? "koklo" : "claude",
          } as const),
    organizationId: "org-a",
    locale: "fr",
    timeZone: "UTC",
  });

  function doors(withAi: boolean) {
    const deps = {
      db,
      codecs: defaultCodecs(),
      requestSync: async () => true,
      cipher: null,
      ...(withAi ? { llm: new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS) } : {}),
    } as unknown as ApiDeps;
    const served = operationDoorsOf(deps, {
      authHandler: async () => new Response(null, { status: 204 }),
      authSecret: "unused",
      publicUrl: PUBLIC_URL,
      loginMethods: { github: false, magicLink: false },
      previewModules: ["framing", "design"],
      messages: [designMessages],
    });
    return (door: "screen" | "mcp" | "agent", operation: string, input: Record<string, unknown>) =>
      // biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
      served.invoker.invoke(door, operation, input, session(door)) as Promise<any>;
  }

  const changesOf = async () =>
    (
      await db.execute(
        sql`select op, "before", "after" from spec_changes where kind = 'design.system' order by id`,
      )
    ).rows as {
      op: string;
      before: Record<string, unknown> | null;
      after: Record<string, unknown> | null;
    }[];

  it("writes the system Koklo proposes on the screen, then another direction that keeps the first in the history", async () => {
    const invoke = doors(true);
    const first = await invoke("screen", "design.proposeSystem", { projectId });
    expect(first.system).toMatchObject({ state: "proposed", proposed: { by: "koklo" } });
    expect(first.system.colors.map((color: { name: string }) => color.name)).toEqual([
      "Prune",
      "Rose poudré",
      "Crème",
      "Or",
      "Encre",
    ]);
    expect(first.system.typography.titles.font).toBe("Fraunces");
    expect(first.system.components).toHaveLength(8);
    expect(first.supportsProposed).toBe(true);
    const read = await invoke("screen", "design.system", { projectId });
    expect(read.system.why).toHaveLength(4);
    expect((await invoke("screen", "design.supports", { projectId })).supports).toHaveLength(3);
    const sober = await invoke("mcp", "design.proposeSystem", {
      projectId,
      direction: "plus sobre",
    });
    expect(sober.system.typography.titles.font).toBe("Inter");
    const changes = await changesOf();
    expect(changes.map((change) => change.op)).toEqual(["upsert", "upsert"]);
    expect(
      (changes[1]?.before?.typography as { titles: { font: string } } | undefined)?.titles.font,
    ).toBe("Fraunces");
    const log = await db.execute(
      sql`select count(*)::int as n from core_activity where operation_id = 'design.proposeSystem'`,
    );
    expect((log.rows[0] as { n: number }).n).toBe(2);
  });

  it("says no AI is set up and keeps the previous proposal", async () => {
    await doors(true)("screen", "design.proposeSystem", { projectId });
    await expect(
      doors(false)("screen", "design.proposeSystem", { projectId, direction: "plus sobre" }),
    ).rejects.toMatchObject({ messageKey: "kit.error.agentUnavailable" });
    const read = await doors(false)("screen", "design.system", { projectId });
    expect(read.system.typography.titles.font).toBe("Fraunces");
  });

  it("never nests a model run on Koklo's door: Koklo passes the system it writes in the conversation", async () => {
    const invoke = doors(true);
    await expect(invoke("agent", "design.proposeSystem", { projectId })).rejects.toMatchObject({
      messageKey: "kit.error.agentNested",
    });
    const system = {
      colors: [
        { name: "Ardoise", value: "#2F3437", usage: "Texte et actions" },
        { name: "Blanc", value: "#FFFFFF", usage: "Fond" },
      ],
      typography: { titles: { font: "Inter", weight: 600 }, text: { font: "Inter" } },
      components: [{ name: "Bouton principal", tokens: ["Ardoise"] }],
      why: ["Plus sobre, comme demandé."],
    };
    const out = await invoke("agent", "design.proposeSystem", {
      projectId,
      direction: "plus sobre",
      system,
    });
    expect(out.system).toMatchObject({ state: "proposed", proposed: { by: "koklo" } });
    expect(out.system.why).toEqual(["Plus sobre, comme demandé."]);
    await expect(invoke("agent", "design.dismissSystem", { projectId })).resolves.toEqual({
      dismissed: true,
    });
    expect((await invoke("screen", "design.system", { projectId })).system).toBeNull();
  });

  it("does not replace a validated system, and the client side may not ask", async () => {
    await finDesign();
    await expect(
      doors(true)("screen", "design.proposeSystem", { projectId }),
    ).rejects.toMatchObject({ messageKey: "design.error.notProposed" });
    const call = instance();
    expect((await call("marie", "design.proposeSystem", { projectId })).status).not.toBe(200);
  });
});

/** KO-703: the team accepts and sends the design system, the client validates it or asks for a change. */
describe("the design system reviewed by the team and validated by the client (KO-703)", () => {
  const told = async (userId: string) =>
    (
      await db
        .select({
          key: coreNotifications.messageKey,
          app: coreNotifications.app,
          path: coreNotifications.path,
        })
        .from(coreNotifications)
        .where(eq(coreNotifications.userId, userId))
    ).map((row) => `${row.app}${row.path ?? ""} ${row.key}`);

  it("goes from Koklo's proposal to Marie's validation, through a change she asked for", async () => {
    await finDesign(finDesignPropositionEntities("marie"));
    const call = instance();
    // Nothing reaches her before it is sent.
    expect((await call("marie", "design.clientSystem")).json).toMatchObject({ state: null });

    const accepted = await call("moussa", "design.acceptSystem");
    expect(accepted.status).toBe(200);
    expect(accepted.json.system).toMatchObject({
      state: "accepted",
      accepted: { by: "moussa", name: "Moussa Keita" },
    });
    const sent = await call("awa", "design.sendSystem");
    expect([sent.status, sent.json]).toEqual([200, expect.anything()]);
    expect(await told("marie")).toEqual(["idea/design/charte design.notice.systemSent"]);
    expect((await call("awa", "design.sendSystem")).status).toBe(409);

    const hers = (await call("marie", "design.clientSystem")).json;
    expect(hers).toMatchObject({
      state: "to_validate",
      sent: { by: "Awa Diallo" },
      canValidate: true,
      canRequest: true,
    });
    expect(hers.system.colors).toHaveLength(5);
    expect(JSON.stringify(hers)).not.toContain("Le prune vient du logo");
    // The team's pages stay the agency's.
    expect((await call("marie", "design.system")).status).not.toBe(200);
    // The team never validates or asks for her.
    for (const person of ["awa", "moussa"]) {
      expect((await call(person, "design.validateSystem")).status).toBe(403);
      const asked = await call(person, "design.requestSystemChange", {
        projectId,
        text: "Plus de rose",
      });
      expect(asked.status).toBe(403);
    }

    const text = "Le rose poudré est un peu pâle : pouvez-vous le rendre plus soutenu ?";
    expect((await call("marie", "design.requestSystemChange", { projectId, text })).status).toBe(
      200,
    );
    expect(await told("awa")).toContain("design/system design.notice.systemChangeRequested");
    const team = (await call("awa", "design.system")).json;
    expect(team.changes).toEqual([
      expect.objectContaining({ text, author: "Marie Lefèvre", open: true, revision: 1 }),
    ]);
    expect((await call("awa", "design.overview")).json.system.changeRequested).toBe(true);
    expect((await call("marie", "design.clientSystem")).json.state).toBe("change_requested");

    // The team sends it again; she validates.
    expect((await call("awa", "design.sendSystem")).status).toBe(200);
    expect((await call("marie", "design.clientSystem")).json.changes[0].open).toBe(false);
    expect((await call("marie", "design.validateSystem")).status).toBe(200);
    expect(await told("awa")).toContain("design/system design.notice.systemValidated");
    const validated = (await call("moussa", "design.system")).json.system;
    expect(validated).toMatchObject({ state: "validated", validated: { name: "Marie Lefèvre" } });
    expect((await call("awa", "design.overview")).json.client).toBe("Marie");
    expect((await call("marie", "design.validateSystem")).status).toBe(409);

    const log = await db.execute(
      sql`select operation_id from core_activity where operation_id like 'design.%' order by occurred_at`,
    );
    expect((log.rows as { operation_id: string }[]).map((row) => row.operation_id)).toEqual([
      "design.acceptSystem",
      "design.sendSystem",
      "design.requestSystemChange",
      "design.sendSystem",
      "design.validateSystem",
    ]);
    const steps = await db.execute(
      sql`select "after"->>'state' as state from spec_changes where kind = 'design.system' order by id`,
    );
    expect((steps.rows as { state: string }[]).map((row) => row.state)).toEqual([
      "proposed",
      "accepted",
      "accepted",
      "accepted",
      "validated",
    ]);
  });

  it("needs design.write to accept and send: the client side and a team without the Design may not", async () => {
    await finDesign(finDesignPropositionEntities("marie"));
    const call = instance();
    expect((await call("marie", "design.acceptSystem")).status).toBe(403);
    // A Developer of a space where the Design is off holds no design.write there.
    const [product] = await db
      .select({ spaceId: projects.spaceId })
      .from(projects)
      .where(eq(projects.id, projectId));
    await db
      .delete(coreSpaceModules)
      .where(
        and(
          eq(coreSpaceModules.spaceId, product!.spaceId),
          eq(coreSpaceModules.moduleId, "design"),
        ),
      );
    expect((await call("moussa", "design.acceptSystem")).status).toBe(403);
  });
});

describe("the design system edited by hand in the inspector (KO-705)", () => {
  // What design.system gives goes back as it is, a look of null included.
  // biome-ignore lint/suspicious/noExplicitAny: the shape design.system returns.
  const editOf = (system: any, revision = system.revision) => ({
    projectId,
    baseRevision: revision,
    colors: system.colors,
    typography: system.typography,
    // biome-ignore lint/suspicious/noExplicitAny: the shape design.system returns.
    components: system.components,
  });

  it("writes revision 2 of the validated charte, back to accepted and to be sent to Marie again", async () => {
    await finDesign(finDesignCharteEntities("marie", "moussa", "awa"));
    const call = instance();
    expect((await call("marie", "design.clientSystem")).json.state).toBe("validated");
    const read = (await call("awa", "design.system")).json.system;
    expect(read.revision).toBe(1);
    // biome-ignore lint/suspicious/noExplicitAny: the shape design.system returns.
    const colors = read.colors.map((color: any) =>
      color.name === "Prune" ? { ...color, value: "#5A2D55" } : color,
    );
    // biome-ignore lint/suspicious/noExplicitAny: the shape design.system returns.
    const components = read.components.map((component: any) =>
      component.name === "Bouton principal" ? { ...component, look: { radius: 20 } } : component,
    );
    const saved = await call("awa", "design.updateSystem", {
      ...editOf(read),
      colors,
      components,
    });
    expect([saved.status, saved.json]).toEqual([200, expect.anything()]);
    expect(saved.json).toMatchObject({
      backToClient: true,
      system: { revision: 2, state: "accepted", accepted: { by: "awa" }, sent: null },
    });
    const again = (await call("moussa", "design.system")).json.system;
    expect(again.colors.find((color: { name: string }) => color.name === "Prune").value).toBe(
      "#5A2D55",
    );
    expect(again.components[0].look).toMatchObject({ radius: 20 });
    // Her page waits for the team to send it again.
    expect((await call("marie", "design.clientSystem")).json.state).toBeNull();
    expect((await call("awa", "design.sendSystem")).status).toBe(200);
    expect((await call("marie", "design.clientSystem")).json.state).toBe("to_validate");

    // A save from the revision read before is a conflict: nothing is written.
    const stale = await call("moussa", "design.updateSystem", { ...editOf(read), colors });
    expect(stale.status).toBe(409);
    // Neither the client side nor a save that changes nothing writes.
    expect((await call("marie", "design.updateSystem", editOf(again, 2))).status).toBe(403);
    expect((await call("awa", "design.updateSystem", editOf(again, 2))).status).toBe(400);

    const log = await db.execute(
      sql`select operation_id from core_activity where operation_id like 'design.%' order by occurred_at`,
    );
    expect((log.rows as { operation_id: string }[]).map((row) => row.operation_id)).toEqual([
      "design.updateSystem",
      "design.sendSystem",
    ]);
    const steps = await db.execute(
      sql`select "after"->>'state' as state from spec_changes where kind = 'design.system' order by id`,
    );
    expect((steps.rows as { state: string }[]).map((row) => row.state)).toEqual([
      "validated",
      "accepted",
      "accepted",
    ]);
  });
});

describe("the supports the screens are drawn and validated on (KO-706)", () => {
  it("sets the tablet next through writeEntity, logged, and the overview says so", async () => {
    await finDesign();
    const call = instance();
    const before = (await call("moussa", "design.supports")).json;
    expect(before.supports.map((support: { id: string }) => support.id)).toEqual([
      "phone",
      "desktop",
      "tablet",
    ]);
    const set = await call("awa", "design.setSupports", {
      projectId,
      supports: [{ id: "tablet", priority: "then", clientValidates: true }],
    });
    expect([set.status, set.json]).toEqual([200, expect.anything()]);
    expect(set.json.supports).toContainEqual({
      id: "tablet",
      priority: "then",
      width: 768,
      clientValidates: true,
    });
    const overview = (await call("moussa", "design.overview")).json;
    expect(
      overview.supports.find((support: { id: string }) => support.id === "tablet").priority,
    ).toBe("then");
    // Keeping no support, changing nothing, the client side: nothing is written.
    const none = await call("awa", "design.setSupports", {
      projectId,
      supports: [
        { id: "phone", priority: "excluded", clientValidates: false },
        { id: "desktop", priority: "excluded", clientValidates: false },
        { id: "tablet", priority: "excluded", clientValidates: false },
      ],
    });
    expect(none.status).toBe(400);
    const same = await call("awa", "design.setSupports", {
      projectId,
      supports: [{ id: "tablet", priority: "then", clientValidates: true }],
    });
    expect(same.status).toBe(400);
    const hers = await call("marie", "design.setSupports", {
      projectId,
      supports: [{ id: "tablet", priority: "excluded", clientValidates: false }],
    });
    expect(hers.status).toBe(403);
    const log = await db.execute(
      sql`select operation_id from core_activity where operation_id like 'design.%' order by occurred_at`,
    );
    expect((log.rows as { operation_id: string }[]).map((row) => row.operation_id)).toEqual([
      "design.setSupports",
    ]);
    const changes = await db.execute(
      sql`select "after"->'supports'->2->>'priority' as tablet from spec_changes where kind = 'design.supports' order by id`,
    );
    expect((changes.rows as { tablet: string }[]).map((row) => row.tablet)).toEqual([
      "excluded",
      "then",
    ]);
  });
});

/** KO-707: Koklo proposes the list of screens, the team sets one aside, adds one and validates the list, on the three doors. */
describe("the list of screens Koklo proposes and the team validates (KO-707)", () => {
  const session = (door: "screen" | "mcp" | "agent") => ({
    actor:
      door === "screen"
        ? ({ kind: "person", userId: "awa" } as const)
        : ({
            kind: "agent",
            userId: "awa",
            agentId: door === "agent" ? "koklo" : "claude",
          } as const),
    organizationId: "org-a",
    locale: "fr",
    timeZone: "UTC",
  });

  function doors(withAi: boolean) {
    const deps = {
      db,
      codecs: defaultCodecs(),
      requestSync: async () => true,
      cipher: null,
      ...(withAi ? { llm: new SimulatedLlm(KOKLO_PROPOSAL_ANSWERS) } : {}),
    } as unknown as ApiDeps;
    const served = operationDoorsOf(deps, {
      authHandler: async () => new Response(null, { status: 204 }),
      authSecret: "unused",
      publicUrl: PUBLIC_URL,
      loginMethods: { github: false, magicLink: false },
      previewModules: ["framing", "design"],
      messages: [designMessages],
    });
    return (door: "screen" | "mcp" | "agent", operation: string, input: Record<string, unknown>) =>
      // biome-ignore lint/suspicious/noExplicitAny: each test reads the shape its operation returns.
      served.invoker.invoke(door, operation, input, session(door)) as Promise<any>;
  }

  /** The charte Marie validated, with its supports: no list yet. */
  const charteOnly = () =>
    finDesign(
      finDesignCharteEntities("marie", "awa", "awa").filter(
        (entity) => entity.kind === "design.system" || entity.kind === "design.supports",
      ),
    );

  it("proposes board FinDesignListe's 15 screens, sets Compte cliente aside, validates the list and numbers the 14", async () => {
    await charteOnly();
    const invoke = doors(true);
    const proposed = await invoke("screen", "design.proposeScreens", { projectId });
    expect(proposed).toMatchObject({ screens: 15, journeys: 3 });
    const read = await invoke("mcp", "design.screenList", { projectId });
    expect(read.list).toMatchObject({ state: "proposed", proposed: { by: "koklo" } });
    expect(read.rows[7]).toMatchObject({ id: "S-08", title: "Compte cliente", number: "S-08" });
    const aside = await invoke("mcp", "design.dismissScreen", {
      projectId,
      screenId: "S-08",
      reason: "pas de compte en v0.1.0",
    });
    expect(aside.title).toBe("Compte cliente");
    const after = await invoke("screen", "design.screenList", { projectId });
    expect(after.rows[7]).toMatchObject({
      number: null,
      dismissed: { name: "Awa Diallo", reason: "pas de compte en v0.1.0" },
    });
    expect(after.rows[8]).toMatchObject({ id: "S-09", number: "S-08", title: "Votre rendez-vous" });
    expect((await invoke("screen", "design.overview", { projectId })).screens.total).toBe(14);
    // Koklo's own door validates the list as the person who asks.
    const validated = await invoke("agent", "design.validateScreenList", { projectId });
    expect(validated.screens).toBe(14);
    const screens = await invoke("screen", "design.screens", { projectId });
    expect(
      screens.screens.map(
        (screen: { id: string; title: string }) => `${screen.id} ${screen.title}`,
      ),
    ).toContain("S-14 E-mails et SMS");
    expect(screens.list).toMatchObject({ state: "accepted", accepted: { by: "awa" } });
    const journeys = (await invoke("screen", "design.journeys", { projectId })).journeys;
    expect(journeys.map((journey: { count: number }) => journey.count)).toEqual([7, 2, 5]);
    // Every change went through writeEntity, logged.
    const files = await db.execute(
      sql`select count(*)::int as n from spec_changes where kind = 'design.screen'`,
    );
    expect((files.rows[0] as { n: number }).n).toBeGreaterThan(15);
    const log = await db.execute(
      sql`select operation_id from core_activity where operation_id like 'design.%' order by occurred_at`,
    );
    expect((log.rows as { operation_id: string }[]).map((row) => row.operation_id)).toEqual([
      "design.proposeScreens",
      "design.dismissScreen",
      "design.validateScreenList",
    ]);
    await expect(invoke("screen", "design.proposeScreens", { projectId })).rejects.toMatchObject({
      messageKey: "design.error.listValidated",
    });
  });

  it("waits for the accepted charte", async () => {
    await finDesign(
      finDesignPropositionEntities("marie").filter((entity) => entity.kind === "design.system"),
    );
    await expect(
      doors(true)("screen", "design.proposeScreens", { projectId }),
    ).rejects.toMatchObject({ messageKey: "design.error.systemNotAccepted" });
  });

  it("never nests a model run on Koklo's door, and keeps the list when no AI is set up", async () => {
    await charteOnly();
    const invoke = doors(true);
    await expect(invoke("agent", "design.proposeScreens", { projectId })).rejects.toMatchObject({
      messageKey: "kit.error.agentNested",
    });
    const out = await invoke("agent", "design.proposeScreens", {
      projectId,
      list: {
        journeys: [{ title: "Réserver", description: "De l’accueil à la confirmation." }],
        screens: [
          { title: "Accueil", purpose: "Le salon.", journey: "Réserver", features: ["F-001"] },
        ],
      },
    });
    expect(out).toMatchObject({ screens: 1, journeys: 1 });
    await expect(
      doors(false)("screen", "design.proposeScreens", { projectId }),
    ).rejects.toMatchObject({ messageKey: "kit.error.agentUnavailable" });
    const added = await invoke("mcp", "design.addScreen", {
      projectId,
      title: "Prestations",
      journey: "P-reserver",
    });
    expect(added).toEqual({ id: "S-02", journey: "P-reserver" });
    const read = await invoke("screen", "design.screenList", { projectId });
    expect(read.rows.map((row: { title: string }) => row.title)).toEqual([
      "Accueil",
      "Prestations",
    ]);
    const call = instance();
    expect((await call("marie", "design.screenList", { projectId })).status).not.toBe(200);
    expect((await call("marie", "design.validateScreenList", { projectId })).status).not.toBe(200);
  });
});

/** KO-710: Marie reads her screens by journey once the team validated the list, and nothing of the team's reads. */
describe("the client's screens by journey (KO-710)", () => {
  it("gives Marie board FinMarieEcrans once the list is validated, the team's reads still refused", async () => {
    await finDesign();
    const call = instance();
    const { status, json } = await call("marie", "design.clientScreens");
    expect(status).toBe(200);
    expect(json).toMatchObject({
      shared: true,
      counts: { total: 14, validated: 3, toValidate: 1 },
      validatesOn: ["phone", "desktop"],
    });
    expect(json.journeys.map((journey: { title: string }) => journey.title)).toEqual([
      "Réserver",
      "Après la réservation",
      "Espace du salon",
    ]);
    expect(json.journeys[0].screens[3]).toEqual({
      id: "S-04",
      title: "Choix du créneau",
      purpose: "La semaine, les heures libres, l’employée.",
      state: "to_validate",
    });
    for (const operation of ["design.screens", "design.journeys", "design.screenList"]) {
      expect((await call("marie", operation)).status, operation).not.toBe(200);
    }
  });

  it("gives her nothing before the team validated the list", async () => {
    await finDesign(
      finDesignCharteEntities("marie", "awa", "awa").filter(
        (entity) => entity.kind === "design.system" || entity.kind === "design.supports",
      ),
    );
    const { status, json } = await instance()("marie", "design.clientScreens");
    expect(status).toBe(200);
    expect(json).toMatchObject({ shared: false, journeys: [] });
  });
});

/** KO-711: the Design frozen with its version by the Framing, and what it then refuses. */
describe("the Design frozen with its version (KO-711)", () => {
  const freeze = () => ({ projectId, deliverable: "design" });

  it("waits for every screen of the version to be validated by the client", async () => {
    await finDesign();
    const call = instance();
    expect((await call("awa", "design.overview")).json.canFreeze).toBe(false);
    const refused = await call("awa", "framing.freeze", freeze());
    expect(refused.status).toBe(400);
    expect(refused.json.data).toMatchObject({
      key: "framing.error.designNotReady",
      params: { version: "0.1.0", count: 11 },
    });
    expect(await db.select().from(versionDeliverables)).toEqual([]);
  });

  it("freezes board FinDesignFige's Design, then refuses changing its charte, supports and screens in v0.1.0", async () => {
    await finDesign(finDesignFrozenEntities("marie"));
    const call = instance();
    expect((await call("awa", "design.overview")).json.canFreeze).toBe(true);
    const frozen = await call("awa", "framing.freeze", freeze());
    expect(frozen.status).toBe(200);
    expect(frozen.json).toMatchObject({ version: "0.1.0", state: "frozen", changed: true });
    const read = (await call("awa", "design.overview")).json;
    expect(read.frozenFor).toBe("0.1.0");
    expect(Date.parse(read.frozenAt)).not.toBeNaN();
    expect(read.canFreeze).toBe(false);
    expect(read.screens).toEqual({ total: 14, validated: 14, withClient: 0, toReview: 0 });
    const system = (await call("awa", "design.system")).json;
    expect(system.canWrite).toBe(false);
    const edit = await call("awa", "design.updateSystem", {
      projectId,
      baseRevision: system.system.revision,
      colors: system.system.colors.map((color: { name: string }) =>
        color.name === "Prune" ? { ...color, value: "#5A2D55" } : color,
      ),
      typography: system.system.typography,
      components: system.system.components,
    });
    expect(edit.status).toBe(400);
    expect(edit.json.data).toMatchObject({
      key: "design.error.frozen",
      params: { version: "0.1.0" },
    });
    const supports = await call("awa", "design.setSupports", {
      projectId,
      supports: [{ id: "tablet", priority: "then", clientValidates: true }],
    });
    expect(supports.json.data.key).toBe("design.error.frozen");
    const screen = await call("awa", "design.updateScreen", {
      projectId,
      screenId: "S-04",
      baseVersion: 1,
      title: "Choisir un créneau",
    });
    expect(screen.json.data.key).toBe("design.error.versionLocked");
  });
});
