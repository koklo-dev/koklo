import { type KitSpecChange, type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { mockups } from "../koklo.module.ts";
import { S05_CHECK, S05_DESKTOP, S05_PHONE } from "../src/demo/fin-mockups.ts";
import { saveMockup } from "../src/domain/save.ts";
import { compareMockups, readMockup } from "../src/operations/mockup.ts";
import { S05_BRIEF, S05_SYSTEM } from "./fin.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const LEA = "5d2f1b7e-0c4a-4e8b-9f3a-1b2c3d4e5f60";

interface Stored {
  kind: string;
  key: string;
  version: number;
  data: Record<string, unknown>;
}

/** The spec in memory, keyed as the codecs key it; the Design's state change answered by a stand-in. */
function contextOf(
  options: {
    team?: boolean;
    markFails?: boolean;
    design?: boolean;
    /** The version the Design writes the screen's change for (KO-810): null, the screen's own. */
    drawnFor?: string | null;
  } = {},
) {
  const store: Stored[] = [];
  const writes: KitSpecChange[] = [];
  const emit = vi.fn(async () => undefined);
  const call = vi.fn(async (operation: string) => {
    // The sheet and the charte Koklo's check reads (KO-803): board FinMaquettes' S-05, unless the Design is unreadable.
    if (operation === "design.brief" && options.design !== false) return S05_BRIEF;
    if (operation === "design.system" && options.design !== false) return S05_SYSTEM;
    if (operation !== "design.markScreenDrawn") throw new Error(`Unexpected ${operation}`);
    if (options.markFails) throw new Error("locked");
    return {
      previous: "with_client",
      state: "to_review",
      changed: true,
      versionId: options.drawnFor ?? null,
    };
  });
  const keyOf = (kind: string, data: Record<string, unknown>) => {
    const base = data.evolution ? `v${data.evolution}/${data.screen}` : String(data.screen);
    return kind === "mockups.document" ? `${base}/${data.support}` : base;
  };
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: LEA },
    can: async (permission: string) =>
      permission === "team.members" ? options.team !== false : true,
    call,
    emit,
    // The client's change requests (KO-808): none here.
    db: { unscoped: () => ({ select: async () => [] }) },
    people: {
      names: async (ids: string[]) =>
        new Map(ids.filter((id) => id === LEA).map((id) => [id, "Léa"])),
    },
    spec: {
      versions: async () => [
        { number: "0.1.0", current: false, signed: false, deliverables: { design: "frozen" } },
        { number: "0.2.0", current: true, signed: false },
      ],
      list: async (kind: string) =>
        store
          .filter((item) => item.kind === kind)
          .map(({ key, version, data }) => ({ key, version, data })),
      write: async (change: KitSpecChange) => {
        writes.push(change);
        if (change.op === "create") {
          const key = keyOf(change.kind, { ...change.data });
          store.push({ kind: change.kind, key, version: 1, data: { ...change.data } });
          return { key, version: 1 };
        }
        const item = store.find((entry) => entry.kind === change.kind && entry.key === change.key);
        if (!item || item.version !== change.baseVersion || change.op === "delete")
          throw new Error("conflict");
        item.data = { ...change.data };
        item.version += 1;
        return { key: item.key, version: item.version };
      },
    },
  } as unknown as OperationContext;
  return { ctx, store, writes, emit, call };
}

const AGENT = { kind: "agent", name: "Claude Code · poste de Léa" } as const;

describe("saveMockup (KO-802)", () => {
  it("removes a <script> and an onclick when it is saved, and the revision says so", async () => {
    const { ctx, store, emit, call } = contextOf();
    const out = await saveMockup(ctx, {
      screen: "S-05",
      documents: {
        phone:
          '<p>Vos coordonnées</p><script>alert(1)</script><button data-k="cta" onclick="x()">Continuer</button>',
      },
      drawnBy: AGENT,
      at: "2027-02-05T09:30:00.000Z",
    });
    expect(out).toEqual({
      screen: "S-05",
      revision: 1,
      supports: ["phone"],
      removed: { phone: ["<script>", "onclick"] },
      previousState: "with_client",
      check: expect.objectContaining({ lines: expect.any(Array) }),
      versionId: null,
    });
    const yaml = store.find((item) => item.kind === "mockups.mockup")?.data;
    expect(yaml).toEqual({
      screen: "S-05",
      revision: 1,
      supports: ["phone"],
      drawnBy: AGENT,
      pushedBy: LEA,
      at: "2027-02-05T09:30:00.000Z",
      removed: { phone: ["<script>", "onclick"] },
      check: out.check,
    });
    const html = String(store.find((item) => item.key === "S-05/phone")?.data.html);
    expect(html).not.toMatch(/script|onclick/);
    expect(html).toContain('<button data-k="cta">Continuer</button>');
    expect(emit).toHaveBeenCalledWith("mockups.revised", {
      screen: "S-05",
      revision: 1,
      supports: ["phone"],
      drawnBy: "agent",
      removed: 2,
      versionId: null,
    });
    expect(call).toHaveBeenCalledWith("design.markScreenDrawn", {
      projectId: PROJECT,
      screenId: "S-05",
    });
  });

  it("writes the next revision, keeps a support it does not draw again, and rewrites only what changed", async () => {
    const { ctx, store, writes } = contextOf();
    await saveMockup(ctx, {
      screen: "S-05",
      documents: { phone: S05_PHONE, desktop: S05_DESKTOP },
      drawnBy: AGENT,
    });
    writes.length = 0;
    const out = await saveMockup(ctx, {
      screen: "S-05",
      documents: { phone: S05_PHONE.replace("Continuer vers le paiement", "Payer l’acompte") },
      drawnBy: { kind: "person", name: "Awa" },
    });
    expect(out.revision).toBe(2);
    expect(out.supports).toEqual(["phone", "desktop"]);
    expect(writes.map((change) => [change.op, change.kind])).toEqual([
      ["update", "mockups.mockup"],
      ["update", "mockups.document"],
    ]);
    expect(store.find((item) => item.kind === "mockups.mockup")?.data).toMatchObject({
      revision: 2,
      supports: ["phone", "desktop"],
      drawnBy: { kind: "person", name: "Awa" },
    });
    expect(store.find((item) => item.key === "S-05/phone")?.data.html).toContain("Payer l’acompte");
  });

  it("stores Koklo's check of every support of the revision, the kept ones included (KO-803)", async () => {
    const { ctx, store, call } = contextOf();
    await saveMockup(ctx, { screen: "S-05", documents: { phone: S05_PHONE }, drawnBy: AGENT });
    const out = await saveMockup(ctx, {
      screen: "S-05",
      documents: { desktop: S05_DESKTOP },
      drawnBy: AGENT,
    });
    // Board FinMaquettes' lines: the charte and F-007's criteria passed, the message not drawn.
    expect(out.check).toEqual(S05_CHECK);
    expect(store.find((item) => item.kind === "mockups.mockup")?.data.check).toEqual(S05_CHECK);
    expect(call).toHaveBeenCalledWith("design.brief", { projectId: PROJECT, screenId: "S-05" });
    expect(call).toHaveBeenCalledWith("design.system", { projectId: PROJECT });
    // The screen's state changes first (KO-810): the Design says which version the drawing is for.
    const order = call.mock.calls.map((args) => args[0]);
    expect(order.lastIndexOf("design.markScreenDrawn")).toBeLessThan(
      order.lastIndexOf("design.brief"),
    );
  });

  it("still saves when the Design cannot be read: the check says what it could not compare", async () => {
    const { ctx } = contextOf({ design: false });
    const out = await saveMockup(ctx, {
      screen: "S-05",
      documents: { phone: S05_PHONE },
      drawnBy: AGENT,
    });
    expect(out.revision).toBe(1);
    expect(out.check.lines.map((line) => [line.id, line.status])).toEqual([
      ["nocharte", "warning"],
    ]);
  });

  it("refuses a document above 512 KB, and a revision with no document", async () => {
    const { ctx, writes } = contextOf();
    await expect(
      saveMockup(ctx, {
        screen: "S-05",
        documents: { desktop: `<p>${"x".repeat(600 * 1024)}</p>` },
        drawnBy: AGENT,
      }),
    ).rejects.toMatchObject({
      messageKey: "mockups.error.tooLarge",
      params: { support: "desktop", size: 601, max: 512 },
    });
    await expect(
      saveMockup(ctx, { screen: "S-05", documents: {}, drawnBy: AGENT }),
    ).rejects.toMatchObject({
      messageKey: "mockups.error.noDocument",
    });
    expect(writes).toEqual([]);
  });

  it("fails whole when the Design refuses the screen's state (the operation's transaction rolls back)", async () => {
    const { ctx } = contextOf({ markFails: true });
    await expect(
      saveMockup(ctx, { screen: "S-05", documents: { phone: "<p>x</p>" }, drawnBy: AGENT }),
    ).rejects.toThrow("locked");
  });
});

describe("a mockup follows its screen's versions (KO-810)", () => {
  it("writes the change for v0.2.0 in its own folder, v0.1.0's mockup untouched, and reads each", async () => {
    const first = contextOf();
    await saveMockup(first.ctx, {
      screen: "S-05",
      documents: { phone: S05_PHONE, desktop: S05_DESKTOP },
      drawnBy: AGENT,
    });
    // v0.1.0's Design is frozen now: the Design writes the screen's change for v0.2.0.
    const { ctx, store, emit } = contextOf({ drawnFor: "0.2.0" });
    store.push(...first.store);
    const frozen = JSON.stringify(first.store);
    const out = await saveMockup(ctx, {
      screen: "S-05",
      documents: { phone: S05_PHONE.replace("Continuer", "Valider") },
      drawnBy: { kind: "person", name: "Awa" },
    });
    expect(out).toMatchObject({ revision: 2, supports: ["phone", "desktop"], versionId: "0.2.0" });
    expect(JSON.stringify(store.slice(0, first.store.length))).toBe(frozen);
    expect(store.slice(first.store.length).map((item) => item.key)).toEqual([
      "v0.2.0/S-05",
      "v0.2.0/S-05/phone",
      "v0.2.0/S-05/desktop",
    ]);
    expect(store.find((item) => item.key === "v0.2.0/S-05")?.data).toMatchObject({
      evolution: "0.2.0",
      revision: 2,
    });
    // The desktop not drawn again is copied into the version's folder.
    expect(store.find((item) => item.key === "v0.2.0/S-05/desktop")?.data).toMatchObject({
      evolution: "0.2.0",
      html: first.store.find((item) => item.key === "S-05/desktop")?.data.html,
    });
    expect(emit).toHaveBeenCalledWith(
      "mockups.revised",
      expect.objectContaining({ versionId: "0.2.0" }),
    );
    const read = (versionId?: string) =>
      runOperation(
        readMockup,
        { projectId: PROJECT, screenId: "S-05", ...(versionId ? { versionId } : {}) },
        ctx,
      );
    expect((await read())?.mockup).toMatchObject({ versionId: null, revision: 1 });
    expect((await read("0.1.0"))?.mockup).toMatchObject({ versionId: null, revision: 1 });
    const later = (await read("v0.2.0"))?.mockup;
    expect(later).toMatchObject({ versionId: "0.2.0", revision: 2 });
    expect(later?.documents.find((item) => item.support === "phone")?.html).toContain("Valider");
    // The Changes tab's before and after (design.diff reads them): S-05 changed from v0.1.0 to v0.2.0.
    const compared = await runOperation(
      compareMockups,
      { projectId: PROJECT, from: "0.1.0", to: "0.2.0", screenIds: ["S-05", "S-06"] },
      ctx,
    );
    expect(compared.screens).toEqual([
      {
        screen: "S-05",
        changed: true,
        before: expect.objectContaining({ versionId: null, revision: 1, support: "phone" }),
        after: expect.objectContaining({ versionId: "0.2.0", revision: 2, support: "phone" }),
      },
      { screen: "S-06", changed: false, before: null, after: null },
    ]);
    expect(compared.screens[0]?.after?.html).toContain("Valider");
  });
});

describe("mockups.mockup (KO-802)", () => {
  it("gives S-05's revision 2 with its two documents, sanitized, and who sent it", async () => {
    const { ctx } = contextOf();
    await saveMockup(ctx, { screen: "S-05", documents: { phone: S05_PHONE }, drawnBy: AGENT });
    await saveMockup(ctx, {
      screen: "S-05",
      documents: { desktop: S05_DESKTOP },
      drawnBy: AGENT,
      at: "2027-02-05T09:30:00.000Z",
      address: "reserver.salon-lumiere.fr",
    });
    const read = await runOperation(readMockup, { projectId: PROJECT, screenId: "S-05" }, ctx);
    expect(read.mockup).toMatchObject({
      revision: 2,
      supports: ["phone", "desktop"],
      drawnBy: AGENT,
      pushedBy: { kind: "person", name: "Léa" },
      at: "2027-02-05T09:30:00.000Z",
      address: "reserver.salon-lumiere.fr",
      removed: {},
      check: { lines: expect.any(Array) },
    });
    expect(read.mockup?.documents.map((document) => [document.support, document.state])).toEqual([
      ["phone", "drawn"],
      ["desktop", "drawn"],
    ]);
    expect(read.mockup?.documents[1]?.html).toContain("Vos coordonnées");
  });

  it("sanitizes a document pushed through git on the way out", async () => {
    const { ctx, store } = contextOf();
    store.push(
      {
        kind: "mockups.mockup",
        key: "S-05",
        version: 1,
        data: {
          screen: "S-05",
          revision: 1,
          supports: ["phone"],
          drawnBy: AGENT,
          at: "2027-02-05T09:30:00.000Z",
        },
      },
      {
        kind: "mockups.document",
        key: "S-05/phone",
        version: 1,
        data: {
          screen: "S-05",
          support: "phone",
          html: '<img src="https://evil.example/p.png"><script>x</script>',
        },
      },
    );
    const read = await runOperation(readMockup, { projectId: PROJECT, screenId: "S-05" }, ctx);
    expect(read.mockup?.pushedBy).toBeNull();
    expect(read.mockup?.documents[0]?.html).not.toMatch(/evil|script/);
  });

  it("says a screen is not drawn, and refuses the client", async () => {
    const { ctx } = contextOf();
    expect(await runOperation(readMockup, { projectId: PROJECT, screenId: "S-06" }, ctx)).toEqual({
      screen: "S-06",
      requests: [],
      validated: null,
      mockup: null,
    });
    await expect(
      runOperation(
        readMockup,
        { projectId: PROJECT, screenId: "S-05" },
        contextOf({ team: false }).ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "mockups.error.teamOnly" });
  });

  it("is a read of the Design, and the module declares its kinds and event", () => {
    expect(readMockup).toMatchObject({ permission: "design.read", effect: "read" });
    expect(mockups.entities?.map((entity) => entity.kind)).toEqual([
      "mockups.mockup",
      "mockups.document",
    ]);
    expect(Object.keys(mockups.events ?? {})).toEqual([
      "mockups.revised",
      "mockups.drawingChanged",
      "mockups.commentsChanged",
    ]);
  });
});
