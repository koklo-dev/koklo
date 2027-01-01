import type { ModuleHost } from "@koklo/shell";
import { BROWSE_JOURNEYS, BROWSE_SCREENS, browseState } from "./shell-demo-design.ts";

/**
 * The Mockups module's reads for /dev/shell (KO-801): `?open=mockups` opens its window on board FinMaquettesADessiner,
 * the 14 screens of v0.1.0 in 3 journeys (board FinDesign's states: S-01 to S-03 validated by Marie, S-04 with her,
 * S-05 to review, the others to draw), on S-06, the first to draw; `&mockups=nolist` before the team validated the list
 * of screens; `loading` never answers; `failed` cannot read.
 */
export type MockupsDemo = "board" | "nolist" | "loading" | "failed";

const DEMOS: readonly MockupsDemo[] = ["nolist", "loading", "failed"];

export const mockupsDemoOf = (value: string | null): MockupsDemo =>
  DEMOS.find((demo) => demo === value) ?? "board";

/** `mockups.screens` as the module answers it for the board's project. */
function boardRead() {
  const screens = BROWSE_SCREENS.filter((screen) => screen.plannedFor === "0.1.0");
  return {
    listValidated: true,
    version: "0.1.0",
    journeys: BROWSE_JOURNEYS.map((journey) => ({
      id: journey.id,
      title: journey.title,
      screens: screens
        .filter((screen) => screen.journey === journey.id)
        .map((screen) => ({
          id: screen.id,
          title: screen.title,
          journey: screen.journey,
          features: screen.features,
          state: browseState("screens", screen.id),
          mockup: null,
        })),
    })),
    start: "S-06",
    supports: [
      { id: "phone", width: 390, clientValidates: true },
      { id: "desktop", width: 1440, clientValidates: true },
    ],
    client: "Marie",
  };
}

const NO_LIST = {
  listValidated: false,
  version: "0.1.0",
  journeys: [],
  start: null,
  supports: [],
  client: null,
};

export function withDemoMockups(host: ModuleHost, demo: MockupsDemo): ModuleHost {
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) => {
      if (operation !== "mockups.screens") return host.call<Output>(operation, input);
      if (demo === "loading") return new Promise<Output>(() => undefined);
      if (demo === "failed") return Promise.reject(new Error("The demo cannot read the screens."));
      return Promise.resolve((demo === "nolist" ? NO_LIST : boardRead()) as Output);
    },
  };
}
