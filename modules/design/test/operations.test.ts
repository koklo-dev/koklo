import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { finDesignEntities, finDesignFrozenEntities } from "../src/demo/fin-design.ts";
import { howSteps, screenCounts } from "../src/domain/spec.ts";
import { setLogo } from "../src/operations/logo.ts";
import {
  getSupports,
  getSystem,
  listJourneys,
  listScreens,
  overview,
} from "../src/operations/read.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const MARIE = "5d2f1b7e-0c4a-4e8b-9f3a-1b2c3d4e5f60";

type Row = Record<string, unknown> & { id: string };

/** The operations' context over a spec and a logos table kept in memory. */
function contextOf(
  options: {
    entities?: { kind: string; key: string; data: unknown }[];
    permissions?: string[];
    design?: string;
    designAt?: string;
    call?: (operation: string, input: unknown) => Promise<unknown>;
  } = {},
) {
  const entities = options.entities ?? [];
  const permissions = new Set(
    options.permissions ?? ["design.read", "design.write", "team.members"],
  );
  const logos: Row[] = [];
  let next = 0;
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: "awa" },
    can: async (permission: string) => permissions.has(permission),
    // The Mockups module (KO-810), off unless a test answers for it.
    call:
      options.call ??
      (async (operation: string) => {
        throw new Error(`${operation} is off`);
      }),
    people: {
      names: async (ids: readonly string[]) =>
        new Map(ids.filter((id) => id === MARIE).map((id) => [id, "Marie Lefèvre"])),
    },
    spec: {
      list: async (kind: string) =>
        entities
          .filter((entity) => entity.kind === kind)
          .map((entity) => ({ key: entity.key, version: 1, data: entity.data })),
      evolutions: async () => [],
      versions: async () => [
        {
          number: "0.1.0",
          current: true,
          signed: false,
          deliverables: options.design ? { design: options.design } : {},
          ...(options.designAt ? { deliverablesAt: { design: options.designAt } } : {}),
        },
      ],
    },
    db: {
      select: async (_table: unknown, query: { where: { projectId: string } }) =>
        logos.filter((row) => row.projectId === query.where.projectId),
      insert: async (_table: unknown, row: Record<string, unknown>) => {
        next += 1;
        const inserted = { id: String(next), ...row };
        logos.push(inserted);
        return inserted;
      },
      update: async (_table: unknown, by: { id: string }, patch: Record<string, unknown>) => {
        const row = logos.find((item) => item.id === by.id);
        if (row) Object.assign(row, patch);
        return row;
      },
      delete: async (_table: unknown, by: { id: string }) => {
        logos.splice(
          logos.findIndex((item) => item.id === by.id),
          1,
        );
      },
      // The client's change requests (KO-703): none here.
      unscoped: () => ({ select: async () => [] }),
    },
  } as unknown as OperationContext;
  return { ctx, logos };
}

describe("design.overview (KO-701)", () => {
  it("says nothing is proposed yet for a project without a Design", async () => {
    const { ctx } = contextOf();
    const read = await runOperation(overview, { projectId: PROJECT }, ctx);
    expect(read).toEqual({
      canWrite: true,
      empty: true,
      system: null,
      supports: [],
      list: null,
      screens: { total: 0, validated: 0, withClient: 0, toReview: 0 },
      journeys: [],
      version: "0.1.0",
      frozenFor: null,
      frozenAt: null,
      canFreeze: false,
      client: null,
      logo: null,
      drawn: null,
    });
  });

  it("names the screen last drawn that waits for review, for the banner (KO-810)", async () => {
    const asked: unknown[] = [];
    const { ctx } = contextOf({
      entities: finDesignEntities(MARIE),
      call: async (operation, input) => {
        asked.push(input);
        if (operation !== "mockups.mockup") throw new Error("off");
        return {
          mockup: {
            supports: ["phone", "desktop"],
            drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
            pushedBy: { kind: "person", name: "Léa Martin" },
            at: "2027-02-05T09:30:00.000Z",
          },
        };
      },
    });
    const read = await runOperation(overview, { projectId: PROJECT }, ctx);
    expect(read.drawn).toEqual({
      screenId: "S-05",
      title: "Vos coordonnées",
      drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
      sentBy: "Léa",
      supports: ["phone", "desktop"],
    });
    // Only the screens to review are read.
    expect(asked).toHaveLength(read.screens.toReview);
  });

  it("reads board FinDesign: the validated design system, the supports, 3 screens validated on 14", async () => {
    const { ctx } = contextOf({
      entities: finDesignEntities(MARIE),
      permissions: ["design.read", "team.members"],
    });
    const read = await runOperation(overview, { projectId: PROJECT }, ctx);
    expect(read.canWrite).toBe(false);
    expect(read.empty).toBe(false);
    expect(read.client).toBe("Marie");
    expect(read.system?.state).toBe("validated");
    expect(read.system?.validated).toEqual({
      by: MARIE,
      name: "Marie Lefèvre",
      at: "2027-02-03T10:00:00.000Z",
    });
    expect(read.system?.proposed?.name).toBeNull();
    expect(read.system?.colors.map((color) => color.name)).toEqual([
      "Prune",
      "Rose poudré",
      "Crème",
      "Or",
      "Encre",
    ]);
    expect(read.supports.map((support) => [support.id, support.priority])).toEqual([
      ["phone", "first"],
      ["desktop", "then"],
      ["tablet", "excluded"],
    ]);
    expect(read.list?.state).toBe("validated");
    expect(read.screens).toEqual({ total: 14, validated: 3, withClient: 1, toReview: 1 });
    expect(read.journeys).toEqual([
      { id: "P-resa", title: "Réserver", count: 7 },
      { id: "P-apres", title: "Après la réservation", count: 2 },
      { id: "P-salon", title: "Espace du salon", count: 5 },
    ]);
  });

  it("says which version the Design is frozen for, and since when (KO-711)", async () => {
    const { ctx } = contextOf({
      entities: finDesignFrozenEntities(MARIE),
      design: "frozen",
      designAt: "2027-02-06T10:00:00.000Z",
      permissions: ["design.read", "design.write", "framing.manage", "team.members"],
    });
    const read = await runOperation(overview, { projectId: PROJECT }, ctx);
    expect([read.frozenFor, read.frozenAt, read.canFreeze]).toEqual([
      "0.1.0",
      "2027-02-06T10:00:00.000Z",
      false,
    ]);
    expect(read.screens).toEqual({ total: 14, validated: 14, withClient: 0, toReview: 0 });
    // Frozen, the charte and the supports read without their edit buttons.
    expect((await runOperation(getSystem, { projectId: PROJECT }, ctx)).canWrite).toBe(false);
    expect((await runOperation(getSupports, { projectId: PROJECT }, ctx)).canWrite).toBe(false);
  });

  it("lets who manages the framing freeze the Design once every screen is validated (KO-711)", async () => {
    const manager = ["design.read", "design.write", "framing.manage", "team.members"];
    const ready = contextOf({ entities: finDesignFrozenEntities(MARIE), permissions: manager });
    expect((await runOperation(overview, { projectId: PROJECT }, ready.ctx)).canFreeze).toBe(true);
    // Board FinDesign: 3 screens validated on 14, not yet.
    const early = contextOf({ entities: finDesignEntities(MARIE), permissions: manager });
    expect((await runOperation(overview, { projectId: PROJECT }, early.ctx)).canFreeze).toBe(false);
    // Without framing.manage, never.
    const designer = contextOf({ entities: finDesignFrozenEntities(MARIE) });
    expect((await runOperation(overview, { projectId: PROJECT }, designer.ctx)).canFreeze).toBe(
      false,
    );
  });
});

describe("the Design's other reads", () => {
  it("gives the design system whole, with who did each step", async () => {
    const { ctx } = contextOf({ entities: finDesignEntities(MARIE) });
    const { system } = await runOperation(getSystem, { projectId: PROJECT }, ctx);
    expect(system?.typography.titles.font).toBe("Fraunces");
    expect(system?.components).toHaveLength(3);
    expect(system?.accepted?.by).toBe("koklo");
    const empty = contextOf();
    expect(await runOperation(getSystem, { projectId: PROJECT }, empty.ctx)).toEqual({
      canWrite: true,
      system: null,
      client: null,
      product: null,
      changes: [],
    });
  });

  it("names the product the charte is for after the client's company (KO-704)", async () => {
    const { ctx } = contextOf({ entities: finDesignEntities(MARIE) });
    const people = (clients: unknown[]) =>
      Object.assign(ctx, {
        call: async (operation: string) => {
          if (operation !== "projects.people") throw new Error(operation);
          return { agency: [], clients };
        },
      });
    const marie = { name: "Marie Lefèvre", role: "client", company: "Salon Lumière" };
    const read = await runOperation(getSystem, { projectId: PROJECT }, people([marie]));
    expect([read.client, read.product]).toEqual(["Marie", "Salon Lumière"]);
    // A Viewer of the same company names it when the client has none; no company, no name.
    const viewer = { name: "Inès Martin", role: "business", company: " Salon Lumière " };
    const both = await runOperation(
      getSystem,
      { projectId: PROJECT },
      people([{ ...marie, company: null }, viewer]),
    );
    expect(both.product).toBe("Salon Lumière");
    const none = await runOperation(
      getSystem,
      { projectId: PROJECT },
      people([{ ...marie, company: null }]),
    );
    expect(none.product).toBeNull();
  });

  it("gives the supports in their order", async () => {
    const { ctx } = contextOf({ entities: finDesignEntities(MARIE) });
    const { supports } = await runOperation(getSupports, { projectId: PROJECT }, ctx);
    expect(supports.map((support) => support.width)).toEqual([390, 1440, 768]);
  });

  it("lists the screens by number, those of one journey, and leaves set-aside ones out of the counts", async () => {
    const entities = finDesignEntities(MARIE);
    const extra = {
      kind: "design.screen",
      key: "S-15",
      data: {
        id: "S-15",
        title: "Carte cadeau",
        purpose: "",
        journey: "P-resa",
        features: [],
        states: [],
        data: [],
        notes: {},
        state: "proposed",
        dismissed: { by: "koklo", at: "2027-02-04T10:00:00.000Z", reason: "Pas pour v0.1.0" },
      },
    };
    const { ctx } = contextOf({ entities: [extra, ...entities] });
    const all = await runOperation(listScreens, { projectId: PROJECT }, ctx);
    expect(all.screens.map((screen) => screen.id).at(0)).toBe("S-01");
    expect(all.screens.at(-1)).toMatchObject({
      id: "S-15",
      dismissed: { reason: "Pas pour v0.1.0" },
    });
    expect(all.list?.validated?.name).toBe("Marie Lefèvre");
    const after = await runOperation(listScreens, { projectId: PROJECT, journey: "P-apres" }, ctx);
    expect(after.screens.map((screen) => screen.id)).toEqual(["S-08", "S-14"]);
    const { journeys } = await runOperation(listJourneys, { projectId: PROJECT }, ctx);
    expect(journeys[0]).toMatchObject({ id: "P-resa", count: 7, position: 1 });
    expect(journeys[0]?.screens).not.toContain("S-15");
    expect((await runOperation(overview, { projectId: PROJECT }, ctx)).screens.total).toBe(14);
  });
});

describe("design.setLogo", () => {
  it("sets, replaces and removes the client's logo, which the overview gives", async () => {
    const { ctx, logos } = contextOf();
    const png = "data:image/png;base64,iVBORw0KGgo=";
    await runOperation(setLogo, { projectId: PROJECT, logo: png }, ctx);
    expect((await runOperation(overview, { projectId: PROJECT }, ctx)).logo).toBe(png);
    const webp = "data:image/webp;base64,UklGRg==";
    await runOperation(setLogo, { projectId: PROJECT, logo: webp }, ctx);
    expect(logos).toHaveLength(1);
    expect(logos[0]?.logo).toBe(webp);
    await runOperation(setLogo, { projectId: PROJECT, logo: null }, ctx);
    expect(logos).toEqual([]);
    await runOperation(setLogo, { projectId: PROJECT, logo: null }, ctx);
    expect(logos).toEqual([]);
  });
});

describe("the steps of the Design", () => {
  const counts = (validated: number, total = 14) => ({
    total,
    validated,
    withClient: 0,
    toReview: 0,
  });

  it("does the first step not done, in order", () => {
    const states = (facts: Parameters<typeof howSteps>[0]) =>
      howSteps(facts).map((step) => step.state);
    expect(states({ system: null, list: null, counts: counts(0, 0), frozen: false })).toEqual([
      "now",
      "todo",
      "todo",
      "todo",
    ]);
    expect(
      states({ system: "validated", list: "validated", counts: counts(3), frozen: false }),
    ).toEqual(["done", "done", "now", "todo"]);
    expect(
      states({ system: "validated", list: "validated", counts: counts(14), frozen: false }),
    ).toEqual(["done", "done", "done", "now"]);
    expect(states({ system: "proposed", list: null, counts: counts(0), frozen: true })).toEqual([
      "done",
      "done",
      "done",
      "done",
    ]);
  });

  it("counts no screen when there is none", () => {
    expect(screenCounts([])).toEqual(counts(0, 0));
  });
});
