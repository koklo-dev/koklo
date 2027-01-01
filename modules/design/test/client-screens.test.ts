import { type OperationContext, runOperation } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import {
  finDesignListeEntities,
  finDesignVersionEntities,
  type PlannedEntity,
} from "../src/demo/fin-design.ts";
import {
  clientJourneysOf,
  clientScreenStateOf,
  screensSharedWithClient,
} from "../src/domain/client.ts";
import type { Journey, Screen } from "../src/domain/spec.ts";
import { clientScreens } from "../src/operations/client-screens.ts";
import { listScreens } from "../src/operations/read.ts";
import screensAttention from "../src/ui/client/attention-screens.ts";

const PROJECT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const MARIE = "5d2f1b7e-0c4a-4e8b-9f3a-1b2c3d4e5f60";
const CLIENT = ["design.read", "design.validate"];
const input = { projectId: PROJECT };

/** Marie's context over a planned spec in memory; `versions` false for a project without versions. */
function marie(entities: readonly PlannedEntity[], options: { versions?: boolean } = {}) {
  return {
    organizationId: "org",
    projectId: PROJECT,
    actor: { kind: "person", userId: MARIE },
    can: async (permission: string) => CLIENT.includes(permission),
    spec: {
      list: async (kind: string) =>
        entities
          .filter((entity) => entity.kind === kind)
          .map((entity) => ({
            key: entity.key,
            version: 1,
            data: JSON.parse(JSON.stringify(entity.data)),
            ...(entity.plannedFor === undefined ? {} : { plannedFor: entity.plannedFor }),
          })),
      versions: async () =>
        options.versions === false
          ? []
          : [
              { number: "0.1.0", current: true, signed: false },
              { number: "0.2.0", current: false, signed: false },
            ],
      evolutions: async () => [],
    },
  } as unknown as OperationContext;
}

const screen = (id: string, journey: string | null, state: Screen["state"] = "to_draw") =>
  ({
    id,
    title: id,
    purpose: "",
    journey,
    features: [],
    states: [],
    data: [],
    notes: {},
    state,
  }) as Screen;

describe("her screens' words (KO-710)", () => {
  it("says Validé, À valider and Pas encore prêt from the screen's state", () => {
    expect(clientScreenStateOf("validated")).toBe("validated");
    expect(clientScreenStateOf("with_client")).toBe("to_validate");
    for (const state of ["proposed", "to_draw", "to_review"] as const) {
      expect(clientScreenStateOf(state)).toBe("not_ready");
    }
  });

  it("is hers once the team validated the list, not while it is proposed", () => {
    expect(screensSharedWithClient(undefined)).toBe(false);
    expect(screensSharedWithClient({ state: "proposed" })).toBe(false);
    expect(screensSharedWithClient({ state: "accepted" })).toBe(true);
    expect(screensSharedWithClient({ state: "validated" })).toBe(true);
  });

  it("groups the screens by journey in their order, set-aside ones left out, loose ones last", () => {
    const journeys: Journey[] = [
      { id: "P-b", title: "B", description: "", position: 2, screens: ["S-03", "S-02"] },
      { id: "P-a", title: "A", description: "", position: 1, screens: ["S-01"] },
      { id: "P-empty", title: "Vide", description: "", position: 3, screens: [] },
    ];
    const dismissed = {
      ...screen("S-05", "P-a"),
      dismissed: { by: "lea", at: "2027-02-04T10:00:00.000Z", reason: "plus tard" },
    };
    const groups = clientJourneysOf(journeys, [
      screen("S-02", "P-b"),
      screen("S-03", "P-b", "validated"),
      screen("S-01", "P-a", "with_client"),
      screen("S-04", null),
      screen("S-06", "P-gone"),
      dismissed,
    ]);
    expect(groups.map((group) => [group.id, group.screens.map((item) => item.id)])).toEqual([
      ["P-a", ["S-01"]],
      ["P-b", ["S-03", "S-02"]],
      [null, ["S-04", "S-06"]],
    ]);
    expect(groups[0]?.screens[0]?.state).toBe("to_validate");
  });
});

describe("what waits for her on the desktop: her screens (KO-808)", () => {
  const seen = (toValidate: number, canValidate = true) => ({
    shared: true,
    canValidate,
    counts: { total: 14, validated: 3, toValidate },
    next: toValidate > 0 ? { id: "S-04", title: "Choix du créneau" } : null,
  });

  it("opens the one screen waiting for her, or the list when several wait", () => {
    expect(screensAttention(seen(1), "fr")).toEqual([
      {
        id: "design-screens",
        path: "/design/ecrans/S-04",
        title: "L’écran « Choix du créneau » attend votre avis",
        detail:
          "Regardez-le comme vos clientes le verront, puis validez-le ou demandez un changement.",
        icon: "devices",
        action: "Voir l’écran",
      },
    ]);
    const two = screensAttention(seen(2), "fr");
    expect(two.map((item) => [item.path, item.title])).toEqual([
      ["/design/ecrans", "2 écrans attendent votre avis"],
    ]);
  });

  it("says nothing when none waits, to a Viewer, or before the list is hers", () => {
    expect(screensAttention(seen(0), "fr")).toEqual([]);
    expect(screensAttention(seen(1, false), "fr")).toEqual([]);
    expect(screensAttention({ ...seen(1), shared: false }, "fr")).toEqual([]);
    expect(screensAttention(null, "fr")).toEqual([]);
  });
});

describe("design.clientScreens: Les écrans in her Votre projet (KO-710)", () => {
  it("gives board FinMarieEcrans: v0.1.0's 14 screens in three journeys, 3 validated, 1 waiting for her", async () => {
    const read = await runOperation(clientScreens, input, marie(finDesignVersionEntities(MARIE)));
    expect(read.shared).toBe(true);
    expect(read.version).toBe("0.1.0");
    // S-15 is planned for v0.2.0: not among the screens of the version she follows.
    expect(read.counts).toEqual({ total: 14, validated: 3, toValidate: 1 });
    expect(read.validatesOn).toEqual(["phone", "desktop"]);
    // She validates screens; the first waiting for her opens from her desktop's card (KO-808).
    expect(read.canValidate).toBe(true);
    expect(read.next).toEqual({ id: "S-04", title: "Choix du créneau" });
    expect(read.journeys.map((journey) => [journey.title, journey.screens.length])).toEqual([
      ["Réserver", 7],
      ["Après la réservation", 2],
      ["Espace du salon", 5],
    ]);
    expect(read.journeys[0]?.screens.slice(2, 5)).toEqual([
      {
        id: "S-03",
        title: "Détail d’une prestation",
        purpose: "Ce qui est compris, et « Choisir ».",
        state: "validated",
      },
      {
        id: "S-04",
        title: "Choix du créneau",
        purpose: "La semaine, les heures libres, l’employée.",
        state: "to_validate",
      },
      // Drawn, but still with the team.
      {
        id: "S-05",
        title: "Vos coordonnées",
        purpose: "Nom, téléphone et e-mail, sans compte.",
        state: "not_ready",
      },
    ]);
    expect(read.journeys[1]?.screens.map((item) => item.title)).toEqual([
      "Votre rendez-vous",
      "E-mails et SMS",
    ]);
    // Only her words: no features, notes or states to code.
    expect(Object.keys(read.journeys[0]?.screens[0] ?? {}).sort()).toEqual([
      "id",
      "purpose",
      "state",
      "title",
    ]);
  });

  it("shows the list the team has just validated: three journeys, every screen Pas encore prêt", async () => {
    // The 15 screens Koklo proposed, numbered and validated by the team (KO-707): all to draw.
    const entities = finDesignListeEntities(MARIE, "lea", "awa").map((entity) =>
      entity.kind === "design.screen-list"
        ? { ...entity, data: { ...(entity.data as object), state: "accepted" } }
        : entity.kind === "design.screen"
          ? { ...entity, data: { ...(entity.data as Screen), state: "to_draw" } }
          : entity,
    );
    const read = await runOperation(clientScreens, input, marie(entities, { versions: false }));
    expect(read.shared).toBe(true);
    expect(read.journeys).toHaveLength(3);
    const all = read.journeys.flatMap((journey) => journey.screens);
    // "Compte cliente" was set aside: never hers.
    expect(all.map((item) => item.title)).not.toContain("Compte cliente");
    expect(all).toHaveLength(14);
    expect(new Set(all.map((item) => item.state))).toEqual(new Set(["not_ready"]));
    expect(read.counts).toEqual({ total: 14, validated: 0, toValidate: 0 });
    expect(read.next).toBeNull();
  });

  it("gives nothing while the list is proposed, or before any list", async () => {
    const proposed = await runOperation(
      clientScreens,
      input,
      marie(finDesignListeEntities(MARIE, "lea", "awa")),
    );
    expect(proposed).toEqual({
      shared: false,
      version: null,
      counts: { total: 0, validated: 0, toValidate: 0 },
      validatesOn: [],
      canValidate: false,
      next: null,
      journeys: [],
    });
    const none = await runOperation(clientScreens, input, marie([]));
    expect(none.shared).toBe(false);
  });

  it("keeps the team's reads refused to her", async () => {
    await expect(
      runOperation(listScreens, input, marie(finDesignVersionEntities(MARIE))),
    ).rejects.toThrow("The Design is the agency's.");
  });
});
