import { describe, expect, it } from "vitest";
import {
  type DesignScreenRow,
  journeysOf,
  keptSupports,
  listValidated,
  startScreen,
} from "../src/domain/screens.ts";
import { FIN_JOURNEYS, FIN_SCREENS, FIN_SUPPORTS, LATER_SCREENS } from "./fin.ts";

const none = new Set<string>();

describe("the screens by journey (KO-801)", () => {
  it("lists the three journeys and their screens in order, S-06 first to draw", () => {
    const journeys = journeysOf({
      screens: FIN_SCREENS,
      journeys: FIN_JOURNEYS,
      mockups: [],
      drawing: none,
    });
    expect(
      journeys.map((journey) => [journey.title, journey.screens.map((screen) => screen.id)]),
    ).toEqual([
      ["Réserver", ["S-01", "S-02", "S-03", "S-04", "S-05", "S-06", "S-07"]],
      ["Après la réservation", ["S-08", "S-14"]],
      ["Espace du salon", ["S-09", "S-10", "S-11", "S-12", "S-13"]],
    ]);
    expect(startScreen(journeys)).toBe("S-06");
  });

  it("leaves out the screens set aside, still proposed or of another version", () => {
    const journeys = journeysOf({
      screens: [
        ...FIN_SCREENS,
        LATER_SCREENS[1] as DesignScreenRow,
        {
          ...FIN_SCREENS[0],
          id: "S-20",
          state: "proposed" as const,
          journey: null,
        } as DesignScreenRow,
      ],
      journeys: FIN_JOURNEYS,
      mockups: [],
      drawing: none,
    });
    const ids = journeys.flatMap((journey) => journey.screens.map((screen) => screen.id));
    expect(ids).toHaveLength(14);
    expect(ids).not.toContain("S-15");
    expect(ids).not.toContain("S-16");
  });

  it("puts the screens of no journey last, and says which are drawn or being drawn", () => {
    const loose = { ...FIN_SCREENS[6], id: "S-17", title: "Mentions légales", journey: null };
    const journeys = journeysOf({
      screens: [...FIN_SCREENS, loose as DesignScreenRow],
      journeys: FIN_JOURNEYS,
      mockups: [{ screen: "S-05", revision: 2, supports: ["desktop", "phone"] }],
      drawing: new Set(["S-07", "S-01"]),
    });
    expect(journeys.at(-1)).toMatchObject({ id: null, title: null, screens: [{ id: "S-17" }] });
    const all = journeys.flatMap((journey) => journey.screens);
    expect(all.find((screen) => screen.id === "S-05")?.mockup).toEqual({
      revision: 2,
      supports: ["phone", "desktop"],
    });
    expect(all.find((screen) => screen.id === "S-07")?.state).toBe("drawing");
    // A validated screen stays validated while a retouch is drawn (KO-807 sends it back once saved).
    expect(all.find((screen) => screen.id === "S-01")?.state).toBe("validated");
  });

  it("opens on the first to review when nothing is left to draw, else the first screen", () => {
    const drawn = FIN_SCREENS.map((screen) =>
      screen.state === "to_draw" ? { ...screen, state: "validated" as const } : screen,
    );
    expect(
      startScreen(
        journeysOf({ screens: drawn, journeys: FIN_JOURNEYS, mockups: [], drawing: none }),
      ),
    ).toBe("S-05");
    const validated = FIN_SCREENS.map((screen) => ({ ...screen, state: "validated" as const }));
    expect(
      startScreen(
        journeysOf({ screens: validated, journeys: FIN_JOURNEYS, mockups: [], drawing: none }),
      ),
    ).toBe("S-01");
    expect(startScreen([])).toBeUndefined();
  });

  it("keeps the supports of the version, the main one first", () => {
    expect(keptSupports(FIN_SUPPORTS).map((support) => support.id)).toEqual(["phone", "desktop"]);
  });

  it("knows a validated list", () => {
    expect(listValidated(null)).toBe(false);
    expect(listValidated({ state: "proposed" })).toBe(false);
    expect(listValidated({ state: "accepted" })).toBe(true);
    expect(listValidated({ state: "validated" })).toBe(true);
  });
});
