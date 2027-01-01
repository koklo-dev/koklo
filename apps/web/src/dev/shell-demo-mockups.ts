import type { ModuleHost } from "@koklo/shell";
import { BROWSE_JOURNEYS, BROWSE_SCREENS, browseState } from "./shell-demo-design.ts";

/**
 * The Mockups module's reads for /dev/shell (KO-801, KO-802): `?open=mockups` opens its window on board
 * FinMaquettesADessiner, the 14 screens of v0.1.0 in 3 journeys (board FinDesign's states: S-01 to S-03 validated by
 * Marie, S-04 with her, S-05 drawn and to review, the others to draw), on S-06, the first to draw; `&mockups=drawn`
 * opens S-05, drawn by Claude Code on the phone and the desktop (boards FinMaquettes and FinMaquettesOrdinateur);
 * `&mockups=phoneonly` has S-05 drawn on the phone only; `&mockups=faults` has Koklo's check warn about a colour outside
 * the charte, a criterion without its element and a title cut on the phone (KO-803); `&mockups=unchecked` is a revision
 * saved before Koklo checked mockups; `&mockups=nolist` before the team validated the list of
 * screens; `loading` never answers; `failed` cannot read.
 */
export type MockupsDemo =
  | "board"
  | "drawn"
  | "phoneonly"
  | "faults"
  | "unchecked"
  | "nolist"
  | "loading"
  | "failed";

const DEMOS: readonly MockupsDemo[] = [
  "drawn",
  "phoneonly",
  "faults",
  "unchecked",
  "nolist",
  "loading",
  "failed",
];

export const mockupsDemoOf = (value: string | null): MockupsDemo =>
  DEMOS.find((demo) => demo === value) ?? "board";

/** Where the window opens: on S-05 for the drawn demos, else on the screen it picks (S-06). */
export const mockupsDemoAt = (demo: MockupsDemo): string | undefined =>
  demo === "drawn" || demo === "phoneonly" || demo === "faults" || demo === "unchecked"
    ? "/screen/S-05"
    : undefined;

const supportsOf = (demo: MockupsDemo) =>
  demo === "phoneonly" ? ["phone" as const] : ["phone" as const, "desktop" as const];

/** `mockups.screens` as the module answers it for the board's project. */
function boardRead(demo: MockupsDemo) {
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
          mockup: screen.id === "S-05" ? { revision: 2, supports: supportsOf(demo) } : null,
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

/**
 * The module's own sample of S-05 (`modules/mockups/src/demo/fin-mockups.ts`), the documents the seed stores too: read
 * the way the desktop finds the modules (`workspace-modules.ts`), so the demo shows exactly what the module ships.
 */
const SAMPLE = import.meta.glob<{
  S05_PHONE: string;
  S05_DESKTOP: string;
  S05_MOCKUP: { drawnBy: { kind: "agent"; name: string }; address: string };
  S05_CHECK: { lines: { id: string; status: "passed" | "warning" }[] };
  S05_FAULTS_PHONE: string;
  S05_FAULTS_CHECK: { lines: { id: string; status: "passed" | "warning" }[] };
}>("../../../../modules/mockups/src/demo/fin-mockups.ts");

/** `mockups.mockup` for S-05 as the module answers it: version 2, sent by Léa 4 minutes ago, with Koklo's check. */
async function s05Read(demo: MockupsDemo) {
  const load = Object.values(SAMPLE)[0];
  if (!load) throw new Error("The Mockups module's sample is not in this repository.");
  const sample = await load();
  const documents = [
    {
      support: "phone" as const,
      html: demo === "faults" ? sample.S05_FAULTS_PHONE : sample.S05_PHONE,
    },
    ...(demo === "phoneonly" ? [] : [{ support: "desktop" as const, html: sample.S05_DESKTOP }]),
  ];
  return {
    screen: "S-05",
    mockup: {
      revision: 2,
      supports: supportsOf(demo),
      drawnBy: sample.S05_MOCKUP.drawnBy,
      pushedBy: { kind: "person", name: "Léa" },
      at: new Date(Date.now() - 4 * 60_000).toISOString(),
      address: sample.S05_MOCKUP.address,
      removed: {},
      // Koklo's check as the save stores it, computed by the module from the same documents (KO-803).
      check:
        demo === "unchecked"
          ? null
          : demo === "faults"
            ? sample.S05_FAULTS_CHECK
            : sample.S05_CHECK,
      documents: documents.map((document) => ({
        ...document,
        state: "drawn",
        bytes: new TextEncoder().encode(document.html).length,
      })),
    },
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
      if (operation === "mockups.mockup") {
        const { screenId } = input as { screenId: string };
        if (screenId !== "S-05")
          return Promise.resolve({ screen: screenId, mockup: null } as Output);
        return s05Read(demo) as Promise<Output>;
      }
      if (operation !== "mockups.screens") return host.call<Output>(operation, input);
      if (demo === "loading") return new Promise<Output>(() => undefined);
      if (demo === "failed") return Promise.reject(new Error("The demo cannot read the screens."));
      return Promise.resolve((demo === "nolist" ? NO_LIST : boardRead(demo)) as Output);
    },
  };
}
