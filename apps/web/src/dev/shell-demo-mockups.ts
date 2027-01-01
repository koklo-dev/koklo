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
 * screens; `loading` never answers; `failed` cannot read. KO-804: the board's Agent tab lists Léa's agent token;
 * `&mockups=drawing` opens S-05 while Claude Code draws it on Léa's machine (board FinMaquettesEnCours), its steps
 * reported, nothing pushed yet; `&mockups=silent` the same session with no step for 42 minutes; `&mockups=noagent` has
 * no agent token. KO-805: `&mockups=koklo` opens S-06 while Koklo draws it at Awa's request, its steps reported;
 * `&mockups=nokey` answers `Dessiner avec Koklo` as an organization without an AI key; elsewhere Koklo's drawing
 * answers after a moment and, the demo keeping nothing, leaves the screen as it was. KO-806: `Valider, envoyer à Marie`
 * answers as the module would (refused for `phoneonly`, Marie validating on the desktop too); "Jouer" on S-05 follows
 * its button to S-06, not drawn. KO-807: a retouch by hand or asked of an agent answers as the module would, the demo
 * keeping nothing; `&mockups=retouchfail` refuses the retouch by hand (the mockup changed in the meantime). KO-808:
 * `&mockups=asked` has Marie's change request on S-05, back to review, in the Avis tab. KO-809: `&mockups=avis` opens
 * S-04, with Marie, her word pinned yesterday on its button and Léa's answer this morning (board FinMaquettesAvis);
 * `&mockups=avismany` has three more words on S-04: one on a point, one resolved, one on the computer, and one left on
 * version 2 on an element since removed (`Sur une version précédente`). An answer or a resolution answers as the module
 * would, the demo keeping nothing.
 */
export type MockupsDemo =
  | "board"
  | "drawn"
  | "phoneonly"
  | "faults"
  | "unchecked"
  | "nolist"
  | "loading"
  | "failed"
  | "drawing"
  | "silent"
  | "noagent"
  | "koklo"
  | "nokey"
  | "retouchfail"
  | "asked"
  | "avis"
  | "avismany";

const DEMOS: readonly MockupsDemo[] = [
  "avis",
  "avismany",
  "asked",
  "retouchfail",
  "koklo",
  "nokey",
  "drawing",
  "silent",
  "noagent",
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
  demo === "drawn" ||
  demo === "asked" ||
  demo === "retouchfail" ||
  demo === "phoneonly" ||
  demo === "faults" ||
  demo === "unchecked" ||
  demo === "drawing" ||
  demo === "silent"
    ? "/screen/S-05"
    : avisDemo(demo)
      ? "/screen/S-04"
      : undefined;

/** The demos of Marie's pinned words on S-04 (KO-809, board FinMaquettesAvis). */
const avisDemo = (demo: MockupsDemo) => demo === "avis" || demo === "avismany";

/** The demos where Claude Code draws S-05 (board FinMaquettesEnCours): nothing pushed yet. */
const drawingDemo = (demo: MockupsDemo) => demo === "drawing" || demo === "silent";

/** A refusal of the demo's server, with the message key a Kit error carries. */
class MockupsDemoError extends Error {
  readonly key: string;
  readonly params: Readonly<Record<string, unknown>>;
  constructor(key: string, params: Readonly<Record<string, unknown>> = {}) {
    super(key);
    this.key = key;
    this.params = params;
  }
}

/**
 * `mockups.drawings` for S-06 while Koklo draws it (KO-805): asked by Awa a minute ago, the charte and the features read,
 * drawing on the phone and the desktop, the check next.
 */
function kokloRead() {
  const at = new Date(Date.now() - 60_000).toISOString();
  return {
    drawings: [
      {
        id: "5b4a3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d",
        screen: "S-06",
        drawer: "koklo",
        token: null,
        startedBy: { name: "Awa Diallo" },
        steps: [
          { label: "A lu la charte validée", state: "done", at },
          { label: "A lu F-016, F-011 et 5 critères", state: "done", at },
          { label: "A lu les écrans voisins", state: "done", at },
          { label: "Dessine sur téléphone et ordinateur", state: "current", at },
          { label: "Contrôle le dessin", state: "next", at },
        ],
        state: "running",
        startedAt: at,
        endedAt: null,
        lastActivityAt: at,
        silent: false,
        retouch: null,
      },
    ],
  };
}

/** Léa's agent token, named after her machine (KO-709). */
const LEA_TOKEN = {
  id: "7d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  name: "Claude Code · poste de Léa",
};

/**
 * `mockups.drawings` for S-05 as the module answers it: launched by Léa 3 minutes ago, three steps done, drawing on the
 * phone, the desktop next (board FinMaquettesEnCours); `silent`: launched an hour ago, the last step 42 minutes ago.
 */
function drawingRead(demo: MockupsDemo) {
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const silent = demo === "silent";
  const started = ago(silent ? 60 : 3);
  const step = ago(silent ? 42 : 1);
  const steps = [
    { label: "A lu la charte validée", state: "done", at: step },
    { label: "A lu F-007 et 4 critères", state: "done", at: step },
    { label: "A lu les champs du livrable Données", state: "done", at: step },
    { label: "Dessine sur téléphone", state: "current", at: step },
    { label: "Puis sur ordinateur", state: "next", at: step },
  ];
  return {
    drawings: [
      {
        id: "3f2e1d0c-9b8a-4c7d-8e6f-5a4b3c2d1e0f",
        screen: "S-05",
        drawer: "agent",
        token: { ...LEA_TOKEN, agent: "Claude Code" },
        startedBy: { name: "Léa Martin" },
        steps,
        state: "running",
        startedAt: started,
        endedAt: null,
        lastActivityAt: step,
        silent,
        retouch: null,
      },
    ],
  };
}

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
          state:
            (drawingDemo(demo) && screen.id === "S-05") ||
            (demo === "koklo" && screen.id === "S-06")
              ? "drawing"
              : browseState("screens", screen.id),
          mockup:
            screen.id === "S-05" && !drawingDemo(demo)
              ? { revision: 2, supports: supportsOf(demo) }
              : screen.id === "S-04" && avisDemo(demo)
                ? { revision: 3, supports: ["phone" as const, "desktop" as const] }
                : null,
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
  S04_PHONE: string;
  S04_DESKTOP: string;
  S04_WORD: string;
  S04_ANSWER: string;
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
    // Marie asked for a change on version 2 yesterday (KO-808): the Avis tab reads it.
    requests:
      demo === "asked"
        ? [
            {
              id: "00000000-0000-4000-8000-000000000808",
              revision: 2,
              text: "Pourquoi pas « Choisir ce créneau » sur le bouton ? « Continuer » ne dit pas grand-chose.",
              at: new Date(Date.now() - 26 * 60 * 60_000).toISOString(),
              author: "Marie Lefèvre",
            },
          ]
        : [],
    validated: null,
    mockup: {
      revision: 2,
      supports: supportsOf(demo),
      drawnBy: sample.S05_MOCKUP.drawnBy,
      pushedBy: { kind: "person", name: "Léa Martin" },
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

/** `mockups.mockup` for S-04 with Marie (KO-809): version 3, sent by Léa yesterday, on the phone and the computer. */
async function s04Read() {
  const load = Object.values(SAMPLE)[0];
  if (!load) throw new Error("The Mockups module's sample is not in this repository.");
  const sample = await load();
  const documents = [
    { support: "phone" as const, html: sample.S04_PHONE },
    { support: "desktop" as const, html: sample.S04_DESKTOP },
  ];
  return {
    screen: "S-04",
    requests: [],
    validated: null,
    mockup: {
      revision: 3,
      supports: ["phone", "desktop"],
      drawnBy: { kind: "agent", name: "Claude Code · poste de Léa" },
      pushedBy: { kind: "person", name: "Léa Martin" },
      at: new Date(Date.now() - 26 * 60 * 60_000).toISOString(),
      address: sample.S05_MOCKUP.address,
      removed: {},
      check: null,
      documents: documents.map((document) => ({
        ...document,
        state: "drawn",
        bytes: new TextEncoder().encode(document.html).length,
      })),
    },
  };
}

/**
 * `mockups.comments` for S-04 (KO-809): Marie's word on the button yesterday afternoon and Léa's answer this morning
 * (board FinMaquettesAvis); `avismany` adds a word on a point, a resolved one, one on the computer and one on version 2.
 */
async function commentsRead(demo: MockupsDemo, screenId: string) {
  if (screenId !== "S-04" || !avisDemo(demo)) {
    return { screen: screenId, revision: null, threads: [], canPin: false, canAnswer: true };
  }
  const load = Object.values(SAMPLE)[0];
  if (!load) throw new Error("The Mockups module's sample is not in this repository.");
  const sample = await load();
  const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 60 * 60_000).toISOString();
  const thread = (
    number: number,
    fields: Partial<{
      support: "phone" | "desktop";
      element: string | null;
      point: { x: number; y: number } | null;
      text: string;
      at: string;
      revision: number;
      current: boolean;
      resolved: { at: string; by: string } | null;
      replies: { id: string; text: string; at: string; author: string; mine: boolean }[];
    }>,
  ) => ({
    id: `00000000-0000-4000-8000-00000000080${number}`,
    number,
    revision: 3,
    support: "phone" as const,
    element: null,
    point: null,
    text: "",
    at: at(19),
    author: "Marie Lefèvre",
    mine: false,
    current: true,
    resolved: null,
    replies: [],
    ...fields,
  });
  const first = thread(1, {
    element: "cta",
    text: sample.S04_WORD,
    replies: [
      {
        id: "00000000-0000-4000-8000-000000000819",
        text: sample.S04_ANSWER,
        at: at(2),
        author: "Léa Martin",
        mine: false,
      },
    ],
  });
  const threads =
    demo === "avismany"
      ? [
          thread(2, {
            revision: 2,
            element: "progress",
            text: "L’étape 2 sur 4 : on ne sait pas ce que sont les autres.",
            at: at(50),
            current: false,
          }),
          first,
          thread(3, {
            point: { x: 300, y: 560 },
            text: "Il reste beaucoup de blanc ici, on pourrait mettre la photo du salon ?",
            at: at(18),
          }),
          thread(4, {
            element: "who",
            text: "« La première libre », c’est clair pour mes clientes.",
            at: at(17),
            resolved: { at: at(1), by: "Léa Martin" },
          }),
          thread(5, {
            support: "desktop",
            element: "brand",
            text: "Le nom du salon pourrait être plus grand sur ordinateur.",
            at: at(16),
          }),
        ]
      : [first];
  return { screen: "S-04", revision: 3, threads, canPin: false, canAnswer: true };
}

export function withDemoMockups(host: ModuleHost, demo: MockupsDemo): ModuleHost {
  return {
    ...host,
    errorOf: (error) =>
      error instanceof MockupsDemoError
        ? { key: error.key, params: error.params }
        : host.errorOf(error),
    call: <Output>(operation: string, input: unknown) => {
      if (operation === "mockups.draw") {
        if (demo === "nokey") {
          return Promise.reject(new MockupsDemoError("kit.error.agentUnavailable"));
        }
        const { screenId } = input as { screenId: string };
        return new Promise<Output>((resolve) =>
          setTimeout(() => resolve({ screen: screenId, revision: 1 } as Output), 1500),
        );
      }
      if (operation === "agents.listTokens") {
        return Promise.resolve(
          (demo === "noagent" ? [] : [{ ...LEA_TOKEN, revokedAt: null }]) as Output,
        );
      }
      if (operation === "mockups.drawings") {
        const { screenId } = input as { screenId?: string };
        if (demo === "koklo") {
          return Promise.resolve(
            (screenId === undefined || screenId === "S-06"
              ? kokloRead()
              : { drawings: [] }) as Output,
          );
        }
        return Promise.resolve(
          (drawingDemo(demo) && (screenId === undefined || screenId === "S-05")
            ? drawingRead(demo)
            : { drawings: [] }) as Output,
        );
      }
      // KO-806: sending S-05 to Marie answers as the module would (the demo keeps nothing); drawn on the phone only, it
      // is refused because Marie validates on the desktop too.
      if (operation === "mockups.sendToClient") {
        const { screenId } = input as { screenId: string };
        if (demo === "phoneonly") {
          return Promise.reject(
            new MockupsDemoError("mockups.error.supportsMissing", {
              id: screenId,
              support: "desktop",
              others: 0,
            }),
          );
        }
        return Promise.resolve({
          screen: screenId,
          revision: 2,
          state: "with_client",
          changed: true,
          notified: 1,
          client: "Marie",
        } as Output);
      }
      // KO-807: a retouch answers as the module would, after a moment, and the demo keeps nothing.
      if (operation === "mockups.retouch") {
        const { screenId } = input as { screenId: string };
        if (demo === "retouchfail") {
          return Promise.reject(
            new MockupsDemoError("mockups.error.revisionChanged", { id: screenId, revision: 3 }),
          );
        }
        return new Promise<Output>((resolve) =>
          setTimeout(
            () =>
              resolve({
                screen: screenId,
                revision: 3,
                changed: ["phone", "desktop"],
                holding: ["phone", "desktop"],
                previousState: "to_review",
                check: { lines: [] },
              } as Output),
            800,
          ),
        );
      }
      if (operation === "mockups.askRetouch") {
        const { screenId, drawer } = input as { screenId: string; drawer: string };
        if (drawer === "koklo") {
          return new Promise<Output>((resolve) =>
            setTimeout(
              () =>
                resolve({
                  screen: screenId,
                  drawer,
                  drawing: null,
                  drawn: { revision: 3 },
                } as Output),
              1500,
            ),
          );
        }
        return Promise.resolve({
          screen: screenId,
          drawer,
          drawing: drawingRead("drawing").drawings[0],
          drawn: null,
        } as Output);
      }
      // The demo keeps nothing: launching, relaunching and abandoning answer as the module would, and change nothing.
      if (operation === "mockups.startDrawing" || operation === "mockups.abandonDrawing") {
        return Promise.resolve(drawingRead("drawing").drawings[0] as Output);
      }
      if (operation === "mockups.comments") {
        const { screenId } = input as { screenId: string };
        return commentsRead(demo, screenId) as Promise<Output>;
      }
      if (operation === "mockups.reply" || operation === "mockups.resolveComment") {
        const { commentId } = input as { commentId: string };
        return Promise.resolve({
          id: commentId,
          at: new Date().toISOString(),
          screen: "S-04",
          resolved: true,
          changed: true,
        } as Output);
      }
      if (operation === "mockups.mockup") {
        const { screenId } = input as { screenId: string };
        if (screenId === "S-04" && avisDemo(demo)) return s04Read() as Promise<Output>;
        if (screenId !== "S-05" || drawingDemo(demo))
          return Promise.resolve({
            screen: screenId,
            requests: [],
            validated: null,
            mockup: null,
          } as Output);
        return s05Read(demo) as Promise<Output>;
      }
      if (operation !== "mockups.screens") return host.call<Output>(operation, input);
      if (demo === "loading") return new Promise<Output>(() => undefined);
      if (demo === "failed") return Promise.reject(new Error("The demo cannot read the screens."));
      return Promise.resolve((demo === "nolist" ? NO_LIST : boardRead(demo)) as Output);
    },
  };
}
