import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { S04_DESKTOP, S04_PHONE } from "../src/demo/fin-mockups.ts";
import {
  changeRequestsOf,
  cleanWords,
  clientScreen,
  requestChange,
  validateScreen,
} from "../src/operations/client.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const MARIE = "5d2f1b7e-0c4a-4e8b-9f3a-1b2c3d4e5f60";
const input = { projectId: PROJECT, screenId: "S-04" };

type HerState = "to_validate" | "validated" | "not_ready";

/**
 * Marie's context (KO-808): S-04 drawn on phone and desktop, revision 3; `design.clientScreens` answered as the Design
 * would from `state`; the Design's client writes, the bell, and the comments table in memory.
 */
function contextOf(
  options: {
    state?: HerState;
    team?: boolean;
    validated?: { revision: number } | null;
    drawn?: boolean;
    validatesOn?: ("phone" | "desktop" | "tablet")[];
  } = {},
) {
  const state = options.state ?? "to_validate";
  const notify = vi.fn(async () => 2);
  const writes: { kind: string; data: Record<string, unknown> }[] = [];
  const rows: Record<string, unknown>[] = [];
  const mockup = {
    screen: "S-04",
    revision: 3,
    supports: ["phone", "desktop"],
    drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
    at: "2027-02-05T10:00:00.000Z",
    address: "reserver.salon-lumiere.fr",
    ...(options.validated
      ? {
          validated: {
            by: MARIE,
            at: "2027-02-06T10:00:00.000Z",
            revision: options.validated.revision,
            supports: ["phone", "desktop"],
          },
        }
      : {}),
  };
  const call = vi.fn(async (operation: string) => {
    switch (operation) {
      case "design.clientScreens":
        return {
          shared: true,
          validatesOn: options.validatesOn ?? ["phone", "desktop"],
          canValidate: options.team !== true,
          journeys: [
            {
              screens: [
                {
                  id: "S-04",
                  title: "Choix du créneau",
                  purpose: "La semaine, les heures libres, l’employée.",
                  state,
                },
              ],
            },
          ],
        };
      case "design.markScreenValidated":
        return { screenId: "S-04", title: "Choix du créneau", state: "validated" };
      case "design.markScreenChangeRequested":
        return { screenId: "S-04", title: "Choix du créneau", state: "to_review" };
      default:
        throw new Error(`Unexpected ${operation}`);
    }
  });
  const db = {
    insert: vi.fn(async (_table: unknown, row: Record<string, unknown>) => {
      const stored = {
        id: "0b8c2a52-34a1-4a7e-9d33-7f1f1bb7c0aa",
        createdAt: new Date("2027-02-06T09:00:00.000Z"),
        ...row,
      };
      rows.push(stored);
      return stored;
    }),
    select: vi.fn(async () => rows),
  };
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    spaceId: "client-space",
    actor: { kind: "person", userId: MARIE },
    can: async (permission: string) =>
      permission === "design.write" ? options.team === true : true,
    call,
    db: { unscoped: () => db },
    people: {
      names: async () => new Map([[MARIE, "Marie Lefèvre"]]),
      organizationName: async () => "Atelier Lumière",
      notify,
    },
    spec: {
      list: async (kind: string) => {
        if (options.drawn === false) return [];
        if (kind === "mockups.mockup") return [{ key: "S-04", version: 4, data: mockup }];
        if (kind === "mockups.document") {
          return [
            {
              key: "S-04/phone",
              version: 1,
              data: { screen: "S-04", support: "phone", html: S04_PHONE },
            },
            {
              key: "S-04/desktop",
              version: 1,
              data: { screen: "S-04", support: "desktop", html: S04_DESKTOP },
            },
          ];
        }
        return [];
      },
      write: vi.fn(async (change: { kind: string; data: Record<string, unknown> }) => {
        writes.push(change);
      }),
    },
  } as unknown as OperationContext;
  return { ctx, call, notify, writes, rows };
}

describe("mockups.clientScreen: a screen sent to Marie (KO-808, board FinMarieEcran)", () => {
  it("gives S-04 on the phone and the computer, sanitized, with the address, and that she may answer", async () => {
    const out = await runOperation(clientScreen, input, contextOf().ctx);
    expect(out.screen).toEqual({
      id: "S-04",
      title: "Choix du créneau",
      purpose: "La semaine, les heures libres, l’employée.",
      state: "to_validate",
    });
    expect(out.revision).toBe(3);
    expect(out.address).toBe("reserver.salon-lumiere.fr");
    expect(out.documents.map((document) => [document.support, document.state])).toEqual([
      ["phone", "drawn"],
      ["desktop", "drawn"],
    ]);
    expect(out.documents[0]?.html).toContain("Choisissez un créneau");
    expect(out.validated).toBeNull();
    expect(out.canAnswer).toBe(true);
    expect(out.agency).toEqual({ name: "Atelier Lumière", elide: "yes" });
    // Only her words: no check, no drawer.
    expect(Object.keys(out)).not.toContain("check");
  });

  it("gives only the supports she validates on", async () => {
    const out = await runOperation(clientScreen, input, contextOf({ validatesOn: ["phone"] }).ctx);
    expect(out.documents.map((document) => document.support)).toEqual(["phone"]);
  });

  it("says when and on what she validated the current revision, not an earlier one", async () => {
    const now = await runOperation(
      clientScreen,
      input,
      contextOf({ state: "validated", validated: { revision: 3 } }).ctx,
    );
    expect(now.validated).toEqual({
      at: "2027-02-06T10:00:00.000Z",
      supports: ["phone", "desktop"],
      by: "Marie Lefèvre",
      mine: true,
    });
    expect(now.canAnswer).toBe(false);
    const before = await runOperation(
      clientScreen,
      input,
      contextOf({ state: "to_validate", validated: { revision: 2 } }).ctx,
    );
    expect(before.validated).toBeNull();
    expect(before.canAnswer).toBe(true);
  });

  it("refuses a screen not sent to her, or not drawn", async () => {
    await expect(
      runOperation(clientScreen, input, contextOf({ state: "not_ready" }).ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.notReady" });
    await expect(
      runOperation(clientScreen, input, contextOf({ drawn: false }).ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.notDrawn" });
  });
});

describe("mockups.validate: Marie validates a screen (KO-808)", () => {
  it("validates S-04 through the Design, records the revision and supports, and tells the team", async () => {
    const { ctx, call, writes, notify } = contextOf();
    const out = await runOperation(validateScreen, { ...input, revision: 3 }, ctx);
    expect(out).toMatchObject({ screen: "S-04", revision: 3, supports: ["phone", "desktop"] });
    expect(call).toHaveBeenCalledWith("design.markScreenValidated", input);
    expect(writes).toHaveLength(1);
    expect(writes[0]?.data.validated).toEqual({
      by: MARIE,
      at: out.validatedAt,
      revision: 3,
      supports: ["phone", "desktop"],
    });
    // The Design's write comes first: it commits on its own and waits for no spec lock (KO-804).
    expect(call.mock.invocationCallOrder.at(-1)).toBeLessThan(
      (ctx.spec.write as unknown as { mock: { invocationCallOrder: number[] } }).mock
        .invocationCallOrder[0] ?? 0,
    );
    expect(notify).toHaveBeenCalledWith({
      to: { holding: "design.write" },
      app: "mockups",
      path: "/screen/S-04",
      message: {
        key: "mockups.notice.validated",
        params: { person: "Marie", named: "yes", title: "Choix du créneau" },
      },
      detail: { key: "mockups.notice.validatedDetail", params: { screen: "S-04" } },
    });
    expect(validateScreen.effect).toBe("irreversible");
    expect(validateScreen.log?.({ input: { ...input, revision: 3 }, output: out })).toEqual({
      key: "mockups.log.validated",
      params: { screen: "S-04", revision: 3 },
    });
  });

  it("refuses the team, and a revision that is no longer the current one", async () => {
    await expect(
      runOperation(validateScreen, { ...input, revision: 3 }, contextOf({ team: true }).ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.clientOnly" });
    const { ctx, call } = contextOf();
    await expect(
      runOperation(validateScreen, { ...input, revision: 2 }, ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.screenChanged", params: { revision: 3 } });
    expect(call).not.toHaveBeenCalledWith("design.markScreenValidated", expect.anything());
  });
});

describe("mockups.requestChange: Marie asks for a change (KO-808)", () => {
  it("sends S-04 back to the team with her words on the revision she read, and tells them", async () => {
    const { ctx, call, rows, notify } = contextOf();
    const out = await runOperation(
      requestChange,
      { ...input, revision: 3, text: "  Pourquoi pas « Choisir ce créneau » ?\u200B  " },
      ctx,
    );
    expect(out.state).toBe("to_review");
    expect(call).toHaveBeenCalledWith("design.markScreenChangeRequested", input);
    expect(rows[0]).toMatchObject({
      organizationId: "org",
      spaceId: "client-space",
      projectId: PROJECT,
      screen: "S-04",
      revision: 3,
      kind: "change",
      authorId: MARIE,
      text: "Pourquoi pas « Choisir ce créneau » ?",
    });
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        app: "mockups",
        path: "/screen/S-04",
        message: {
          key: "mockups.notice.changeRequested",
          params: { person: "Marie", named: "yes", title: "Choix du créneau" },
        },
      }),
    );
    // The team reads it in the Avis tab, with her name.
    expect(await changeRequestsOf(ctx, "S-04")).toEqual([
      {
        id: "0b8c2a52-34a1-4a7e-9d33-7f1f1bb7c0aa",
        revision: 3,
        text: "Pourquoi pas « Choisir ce créneau » ?",
        at: "2027-02-06T09:00:00.000Z",
        author: "Marie Lefèvre",
      },
    ]);
  });

  it("refuses an empty request, the team, and a stale revision", async () => {
    await expect(
      runOperation(requestChange, { ...input, revision: 3, text: "   " }, contextOf().ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.changeEmpty" });
    await expect(
      runOperation(
        requestChange,
        { ...input, revision: 3, text: "x" },
        contextOf({ team: true }).ctx,
      ),
    ).rejects.toMatchObject({ messageKey: "mockups.error.clientOnly" });
    await expect(
      runOperation(requestChange, { ...input, revision: 1, text: "x" }, contextOf().ctx),
    ).rejects.toMatchObject({ messageKey: "mockups.error.screenChanged" });
  });

  it("keeps her line breaks and drops invisible characters", () => {
    expect(cleanWords("a\r\nb\u202E c ")).toBe("a\nb c");
  });
});
