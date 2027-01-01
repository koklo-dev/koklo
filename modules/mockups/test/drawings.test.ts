import { type KitSpecChange, type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { mockups } from "../koklo.module.ts";
import { S05_DESKTOP, S05_PHONE } from "../src/demo/fin-mockups.ts";
import { agentOf, isSilent, mergeSteps, SILENT_AFTER_MS } from "../src/domain/drawings.ts";
import { drawingInstructions } from "../src/domain/instructions.ts";
import {
  abandonDrawing,
  listDrawings,
  pushMockup,
  readInstructions,
  reportDrawing,
  startDrawing,
} from "../src/operations/drawings.ts";
import { FIN_SCREENS, FIN_SUPPORTS, S05_BRIEF, S05_SYSTEM } from "./fin.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const LEA = "5d2f1b7e-0c4a-4e8b-9f3a-1b2c3d4e5f60";
/** Léa's token "Claude Code · poste de Léa", and another of hers, revoked. */
const LEA_AGENT = "0f8e1c2d-3b4a-4c5d-8e6f-7a8b9c0d1e2f";
const REVOKED = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const OTHER = "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a";

type Row = Record<string, unknown> & { id: string };

/**
 * The module's table in memory, the Design's reads and the platform's `agents.listTokens` answered from board
 * FinMaquettesEnCours: Léa launches the drawing of S-05 with her token; `actor` is who calls (Léa on the screen, or her
 * token over MCP).
 */
function contextOf(options: { actor?: "lea" | "agent" | "otherAgent"; team?: boolean } = {}) {
  const rows: Row[] = [];
  const spec: { kind: string; key: string; version: number; data: Record<string, unknown> }[] = [];
  const emit = vi.fn(async () => undefined);
  const matches = (row: Row, where: Record<string, unknown> = {}) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  const call = vi.fn(async (operation: string) => {
    switch (operation) {
      case "design.screens":
        return { list: { state: "accepted" }, version: "0.1.0", screens: FIN_SCREENS };
      case "design.supports":
        return { supports: FIN_SUPPORTS };
      case "design.brief":
        return S05_BRIEF;
      case "design.system":
        return S05_SYSTEM;
      case "design.markScreenDrawn":
        return { previous: "to_draw", state: "to_review", changed: true };
      case "agents.listTokens":
        return [
          { id: LEA_AGENT, name: "Claude Code · poste de Léa", revokedAt: null },
          { id: REVOKED, name: "Cursor · portable", revokedAt: new Date() },
        ];
      default:
        throw new Error(`Unexpected ${operation}`);
    }
  });
  const actor =
    options.actor === "agent"
      ? { kind: "agent", userId: LEA, agentId: LEA_AGENT }
      : options.actor === "otherAgent"
        ? { kind: "agent", userId: LEA, agentId: OTHER }
        : { kind: "person", userId: LEA };
  let next = 0;
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor,
    can: async (permission: string) => permission !== "team.members" || options.team !== false,
    call,
    emit,
    people: { names: async () => new Map([[LEA, "Léa Moreau"]]) },
    spec: {
      list: async (kind: string) => spec.filter((item) => item.kind === kind),
      write: async (change: KitSpecChange) => {
        if (change.op === "create") {
          const key =
            change.kind === "mockups.document"
              ? `${change.data.screen}/${change.data.support}`
              : String(change.data.screen);
          spec.push({ kind: change.kind, key, version: 1, data: { ...change.data } });
          return { key, version: 1 };
        }
        if (change.op !== "update") throw new Error("no delete here");
        const item = spec.find((entry) => entry.kind === change.kind && entry.key === change.key);
        if (!item) throw new Error("missing");
        item.data = { ...change.data };
        item.version += 1;
        return { key: item.key, version: item.version };
      },
    },
    db: {
      select: async (_table: unknown, query: { where?: Record<string, unknown> } = {}) =>
        rows.filter((row) => matches(row, query.where)).map((row) => ({ ...row })),
      insert: async (_table: unknown, values: Record<string, unknown>) => {
        next += 1;
        const row = { id: `00000000-0000-4000-8000-00000000000${next}`, endedAt: null, ...values };
        rows.push(row);
        return { ...row };
      },
      update: async (
        _table: unknown,
        where: Record<string, unknown>,
        changes: Record<string, unknown>,
      ) =>
        rows
          .filter((row) => matches(row, where))
          .map((row) => {
            Object.assign(row, changes);
            return { ...row };
          }),
    },
  } as unknown as OperationContext;
  return { ctx, rows, spec, emit, call };
}

const start = (ctx: OperationContext, screenId = "S-05") =>
  runOperation(startDrawing, { projectId: PROJECT, screenId, tokenId: LEA_AGENT }, ctx);

describe("drawing sessions (KO-804)", () => {
  it("opens a session that waits for Léa's token, and the agent finds it over MCP", async () => {
    const { ctx, rows, emit } = contextOf();
    const session = await start(ctx);
    expect(session).toMatchObject({
      screen: "S-05",
      drawer: "agent",
      token: { id: LEA_AGENT, name: "Claude Code · poste de Léa", agent: "Claude Code" },
      startedBy: { name: "Léa Moreau" },
      steps: [],
      state: "running",
      silent: false,
    });
    expect(rows[0]).toMatchObject({ tokenId: LEA_AGENT, agentName: "Claude Code · poste de Léa" });
    expect(emit).toHaveBeenCalledWith("mockups.drawingChanged", {
      drawing: session.id,
      screen: "S-05",
      state: "running",
      steps: 0,
    });
    // Léa's token sees it; another agent of hers does not.
    const agent = contextOf({ actor: "agent" });
    agent.rows.push(...rows);
    const waiting = await runOperation(listDrawings, { projectId: PROJECT }, agent.ctx);
    expect(waiting.drawings.map((drawing) => drawing.screen)).toEqual(["S-05"]);
    const other = contextOf({ actor: "otherAgent" });
    other.rows.push(...rows);
    expect((await runOperation(listDrawings, { projectId: PROJECT }, other.ctx)).drawings).toEqual(
      [],
    );
  });

  it("abandons the session running on the screen when the drawing is launched again", async () => {
    const { ctx, rows } = contextOf();
    await start(ctx);
    await start(ctx);
    expect(rows.map((row) => row.state)).toEqual(["abandoned", "running"]);
  });

  it("refuses a screen off the list, a revoked token, someone else's token, and the client", async () => {
    const { ctx } = contextOf();
    await expect(start(ctx, "S-99")).rejects.toMatchObject({
      messageKey: "mockups.error.noScreen",
    });
    await expect(
      runOperation(startDrawing, { projectId: PROJECT, screenId: "S-05", tokenId: REVOKED }, ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.noToken" });
    await expect(
      runOperation(startDrawing, { projectId: PROJECT, screenId: "S-05", tokenId: OTHER }, ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.noToken" });
    await expect(start(contextOf({ team: false }).ctx)).rejects.toMatchObject({
      messageKey: "mockups.error.teamOnly",
    });
  });

  it("keeps the steps the agent reports, each done, current or next, and when each was first said", async () => {
    const lea = contextOf();
    const session = await start(lea.ctx);
    const agent = contextOf({ actor: "agent" });
    agent.rows.push(...lea.rows);
    const first = await runOperation(
      reportDrawing,
      {
        projectId: PROJECT,
        drawingId: session.id,
        steps: [
          { label: "A lu la charte validée" },
          { label: "A lu F-007 et 4 critères", state: "done" },
        ],
      },
      agent.ctx,
    );
    expect(first.steps.map((step) => [step.label, step.state])).toEqual([
      ["A lu la charte validée", "done"],
      ["A lu F-007 et 4 critères", "done"],
    ]);
    expect(agent.emit).toHaveBeenCalledWith(
      "mockups.drawingChanged",
      expect.objectContaining({ steps: 2 }),
    );
    // Another agent cannot report on it.
    const other = contextOf({ actor: "otherAgent" });
    other.rows.push(...agent.rows);
    await expect(
      runOperation(
        reportDrawing,
        { projectId: PROJECT, drawingId: session.id, steps: [{ label: "x" }] },
        other.ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "mockups.error.otherAgent" });
  });

  it("saves the push as a revision drawn by the agent, ends its session and gives Koklo's check", async () => {
    const lea = contextOf();
    const session = await start(lea.ctx);
    const agent = contextOf({ actor: "agent" });
    agent.rows.push(...lea.rows);
    const pushed = await runOperation(
      pushMockup,
      {
        projectId: PROJECT,
        screenId: "s-05",
        documents: { phone: S05_PHONE, desktop: S05_DESKTOP },
        address: "https://reserver.salon-lumiere.fr/coordonnees",
      },
      agent.ctx,
    );
    expect(pushed).toMatchObject({
      screen: "S-05",
      revision: 1,
      supports: ["phone", "desktop"],
      previousState: "to_draw",
      drawing: session.id,
    });
    expect(pushed.check.lines.map((line) => line.id)).toEqual([
      "charte",
      "criteria:F-007",
      "states",
    ]);
    expect(agent.rows[0]).toMatchObject({ state: "pushed" });
    expect(agent.spec.find((item) => item.kind === "mockups.mockup")?.data).toMatchObject({
      drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
      address: "reserver.salon-lumiere.fr/coordonnees",
    });
    expect(agent.call).toHaveBeenCalledWith("design.markScreenDrawn", expect.anything());
  });

  it("names the drawer from the token when no session runs, and refuses an empty push", async () => {
    const agent = contextOf({ actor: "agent" });
    const pushed = await runOperation(
      pushMockup,
      { projectId: PROJECT, screenId: "S-05", documents: { phone: S05_PHONE } },
      agent.ctx,
    );
    expect(pushed.drawing).toBeNull();
    expect(agent.spec.find((item) => item.kind === "mockups.mockup")?.data).toMatchObject({
      drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
    });
    await expect(
      runOperation(pushMockup, { projectId: PROJECT, screenId: "S-05", documents: {} }, agent.ctx),
    ).rejects.toMatchObject({ messageKey: "kit.error.invalidInput" });
  });

  it("abandons a running session, and refuses one already ended", async () => {
    const { ctx, rows } = contextOf();
    const session = await start(ctx);
    const out = await runOperation(
      abandonDrawing,
      { projectId: PROJECT, drawingId: session.id },
      ctx,
    );
    expect(out.state).toBe("abandoned");
    expect(rows[0]?.endedAt).toBeInstanceOf(Date);
    await expect(
      runOperation(abandonDrawing, { projectId: PROJECT, drawingId: session.id }, ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.drawingEnded" });
  });

  it("gives the drawing instructions with the supports kept, in English", async () => {
    const { ctx } = contextOf();
    const out = await runOperation(readInstructions, { projectId: PROJECT, screenId: "S-05" }, ctx);
    expect(out.instructions).toContain("`phone` (the main one): 390 CSS px wide");
    expect(out.instructions).toContain("`desktop`: 1440 CSS px wide");
    expect(out.instructions).not.toContain("tablet");
    expect(out.instructions).toContain("koklo design push S-05");
    for (const key of [
      "data-k",
      "data-criterion",
      "data-state",
      "data-goto",
      "mockups_reportDrawing",
    ]) {
      expect(out.instructions).toContain(key);
    }
  });

  it("declares the operations on the Design's permissions and the session's event", () => {
    const ids = mockups.operations.map((operation) => operation.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "mockups.startDrawing",
        "mockups.abandonDrawing",
        "mockups.reportDrawing",
        "mockups.drawings",
        "mockups.push",
        "mockups.instructions",
      ]),
    );
    const permission = (id: string) =>
      mockups.operations.find((operation) => operation.id === id)?.permission;
    expect(permission("mockups.push")).toBe("design.write");
    expect(permission("mockups.drawings")).toBe("design.read");
    expect(Object.keys(mockups.events ?? {})).toContain("mockups.drawingChanged");
  });
});

describe("the sessions' rules (KO-804)", () => {
  const started = new Date("2027-02-05T10:00:00.000Z");
  it("is silent after 30 minutes without a step", () => {
    const quiet = { startedAt: started, steps: [] };
    expect(isSilent(quiet, new Date(started.getTime() + SILENT_AFTER_MS - 1))).toBe(false);
    expect(isSilent(quiet, new Date(started.getTime() + SILENT_AFTER_MS))).toBe(true);
    const spoke = {
      startedAt: started,
      steps: [{ label: "A lu la charte", at: "2027-02-05T10:20:00.000Z" }],
    };
    expect(isSilent(spoke, new Date("2027-02-05T10:40:00.000Z"))).toBe(false);
  });

  it("keeps when an unchanged step was reported", () => {
    const before = [
      { label: "A lu la charte", state: "done" as const, at: "2027-02-05T10:01:00Z" },
    ];
    const now = new Date("2027-02-05T10:05:00.000Z");
    expect(
      mergeSteps(
        before,
        [
          { label: "A lu la charte", state: "done" },
          { label: "Dessine sur téléphone", state: "current" },
        ],
        now,
      ),
    ).toEqual([
      { label: "A lu la charte", state: "done", at: "2027-02-05T10:01:00Z" },
      { label: "Dessine sur téléphone", state: "current", at: now.toISOString() },
    ]);
  });

  it("names the agent from its token", () => {
    expect(agentOf("Claude Code · poste de Léa")).toBe("Claude Code");
    expect(agentOf("Cursor")).toBe("Cursor");
  });

  it("falls back to the phone and the desktop when no support is kept", () => {
    const text = drawingInstructions({ screen: "S-06", supports: [] });
    expect(text).toContain("koklo design push S-06 --phone phone.html --desktop desktop.html");
  });
});
