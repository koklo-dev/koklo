import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";
import { listScreens } from "../src/operations/screens.ts";
import { FIN_JOURNEYS, FIN_SCREENS, FIN_SUPPORTS, LATER_SCREENS } from "./fin.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

/** The operation's context: the Design's reads answered from board FinMaquettesADessiner, the module's data in memory. */
function contextOf(
  options: {
    list?: { state: string } | null;
    permissions?: string[];
    mockups?: unknown[];
    running?: { screen: string }[];
  } = {},
) {
  const permissions = new Set(options.permissions ?? ["design.read", "team.members"]);
  const call = vi.fn(async (operation: string, input: { versionId?: string }) => {
    switch (operation) {
      case "design.screens":
        return {
          list: options.list === undefined ? { state: "accepted" } : options.list,
          version: "0.1.0",
          screens:
            input.versionId === "0.2.0"
              ? LATER_SCREENS.slice(0, 1)
              : [...FIN_SCREENS, ...LATER_SCREENS.slice(1)],
        };
      case "design.journeys":
        return { journeys: FIN_JOURNEYS };
      case "design.supports":
        return { supports: FIN_SUPPORTS };
      case "projects.people":
        return { clients: [{ name: "Marie Lefèvre", role: "client" }] };
      default:
        throw new Error(`Unexpected ${operation}`);
    }
  });
  const select = vi.fn(async () => options.running ?? []);
  const ctx = {
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: "awa" },
    can: async (permission: string) => permissions.has(permission),
    call,
    spec: {
      list: async (kind: string) =>
        kind === "mockups.mockup"
          ? (options.mockups ?? []).map((data) => ({
              key: String((data as { screen: string }).screen),
              version: 1,
              data,
            }))
          : [],
    },
    db: { select },
  } as unknown as OperationContext;
  return { ctx, call, select };
}

describe("mockups.screens (KO-801)", () => {
  it("gives the three journeys of the validated list and opens on S-06, the first screen to draw", async () => {
    const { ctx, select } = contextOf({
      mockups: [
        {
          screen: "S-05",
          revision: 2,
          supports: ["phone", "desktop"],
          drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
          at: "2027-02-05T09:30:00.000Z",
        },
      ],
      running: [{ screen: "S-07" }],
    });
    const out = await runOperation(listScreens, { projectId: PROJECT }, ctx);
    expect(out.listValidated).toBe(true);
    expect(out.version).toBe("0.1.0");
    expect(out.journeys.map((journey) => [journey.title, journey.screens.length])).toEqual([
      ["Réserver", 7],
      ["Après la réservation", 2],
      ["Espace du salon", 5],
    ]);
    expect(out.start).toBe("S-06");
    expect(out.supports).toEqual([
      { id: "phone", width: 390, clientValidates: true },
      { id: "desktop", width: 1440, clientValidates: true },
    ]);
    expect(out.client).toBe("Marie");
    const screens = out.journeys.flatMap((journey) => journey.screens);
    expect(screens.find((screen) => screen.id === "S-05")).toMatchObject({
      state: "to_review",
      mockup: { revision: 2, supports: ["phone", "desktop"] },
    });
    expect(screens.find((screen) => screen.id === "S-07")?.state).toBe("drawing");
    expect(screens.find((screen) => screen.id === "S-06")).toEqual({
      id: "S-06",
      title: "Paiement de l’acompte",
      journey: "P-resa",
      features: ["F-016", "F-011"],
      state: "to_draw",
      mockup: null,
    });
    expect(select).toHaveBeenCalledWith(expect.objectContaining({ name: "mockups_drawings" }), {
      where: { projectId: PROJECT, state: "running" },
    });
  });

  it("reads the screens of the version asked", async () => {
    const { ctx, call } = contextOf();
    const out = await runOperation(listScreens, { projectId: PROJECT, versionId: "v0.2.0" }, ctx);
    expect(call).toHaveBeenCalledWith("design.screens", { projectId: PROJECT, versionId: "0.2.0" });
    expect(out.version).toBe("0.2.0");
    expect(out.journeys.flatMap((journey) => journey.screens.map((screen) => screen.id))).toEqual([
      "S-15",
    ]);
  });

  it("says nothing but that the list is not validated yet", async () => {
    for (const list of [null, { state: "proposed" }]) {
      const { ctx, call } = contextOf({ list });
      expect(await runOperation(listScreens, { projectId: PROJECT }, ctx)).toEqual({
        listValidated: false,
        version: "0.1.0",
        journeys: [],
        start: null,
        supports: [],
        client: null,
      });
      expect(call).toHaveBeenCalledTimes(1);
    }
  });

  it("is refused to the client, who reads her screens in Votre projet", async () => {
    const { ctx, call } = contextOf({ permissions: ["design.read", "design.validate"] });
    await expect(runOperation(listScreens, { projectId: PROJECT }, ctx)).rejects.toMatchObject({
      code: "FORBIDDEN",
      messageKey: "mockups.error.teamOnly",
    });
    expect(call).not.toHaveBeenCalled();
  });
});
