import type { ModuleHost } from "@koklo/shell";
import { demoClientScreens } from "./shell-demo-design.ts";

/**
 * What Marie reads of the design system on /dev/shell?who=marie (KO-703): `&design=sent`, the charte Awa sent her on 4
 * February, to validate; `&design=change`, the change she asked for the next morning, which waits for the team;
 * `&design=validated`, the charte she validated on 5 February. There is no API: the host answers `design.clientSystem`
 * from this data, and a validation or a request holds until the page is reloaded. No board draws her side (the sprint's
 * decision): the page follows her other pages. `&design=screens` (KO-710, board FinMarieEcrans): the charte validated and
 * the list of screens the team validated, `Les écrans` under "La charte" (`design.clientScreens`); before, the other
 * demos answer that the list is not hers yet. From there, a screen she opens (KO-808, boards FinMarieEcran and
 * FinMarieEcranSombre): S-04 on the phone and the computer, waiting for her (`mockups.clientScreen`, `mockups.validate`,
 * `mockups.requestChange`); `&design=screen-validated`, S-04 she validated on 6 February (board FinMarieEcranValide);
 * `&design=screen-failed`, the screen's read fails. KO-809: on S-04 a touch on the mockup pins a word (`mockups.comment`,
 * kept until the page is reloaded); `&design=screen-words` has her word pinned yesterday on `Continuer` and Léa's
 * answer this morning (`mockups.comments`).
 */
export type ClientDesignDemo =
  | "sent"
  | "change"
  | "validated"
  | "screens"
  | "screens-failed"
  | "screen-validated"
  | "screen-failed"
  | "screen-words";

export const clientDesignDemoOf = (value: string | null): ClientDesignDemo | null =>
  value === "sent" ||
  value === "change" ||
  value === "validated" ||
  value === "screens" ||
  value === "screens-failed" ||
  value === "screen-validated" ||
  value === "screen-failed" ||
  value === "screen-words"
    ? value
    : null;

/**
 * The Mockups module's sample of S-04 (`modules/mockups/src/demo/fin-mockups.ts`), read the way the desktop finds the
 * modules, so her page shows exactly the documents the module's seed stores (KO-808).
 */
const SAMPLE = import.meta.glob<{
  S04_PHONE: string;
  S04_DESKTOP: string;
  S04_WORD: string;
  S04_ANSWER: string;
  S04_MOCKUP: { revision: number; address: string };
}>("../../../../modules/mockups/src/demo/fin-mockups.ts");

/** The day she validated S-04 on board FinMarieEcranValide. */
const SCREEN_VALIDATED_AT = "2027-02-06T10:00:00.000Z";

/**
 * `mockups.clientScreen` for S-04 (KO-808, board FinMarieEcran): version 3 on the phone and the computer, waiting for her;
 * validated on 6 February once she did (board FinMarieEcranValide). Another screen she may open is read the same way.
 */
async function demoClientScreen(screenId: string, validatedAt: string | null) {
  const load = Object.values(SAMPLE)[0];
  if (!load) throw new Error("The Mockups module's sample is not in this repository.");
  const sample = await load();
  const row = demoClientScreens()
    .journeys.flatMap((journey) => journey.screens)
    .find((screen) => screen.id === screenId);
  if (!row || row.state === "not_ready") {
    throw Object.assign(new Error("demo: not ready"), { key: "mockups.error.notReady" });
  }
  const validated = validatedAt !== null || row.state === "validated";
  return {
    screen: {
      id: row.id,
      title: row.title,
      purpose: row.purpose,
      state: validated ? "validated" : "to_validate",
    },
    revision: sample.S04_MOCKUP.revision,
    address: sample.S04_MOCKUP.address,
    documents: [
      { support: "phone", state: "drawn", html: sample.S04_PHONE },
      { support: "desktop", state: "drawn", html: sample.S04_DESKTOP },
    ],
    validated: validated
      ? {
          at: validatedAt ?? SCREEN_VALIDATED_AT,
          supports: ["phone", "desktop"],
          by: "Marie Lefèvre",
          mine: true,
        }
      : null,
    canAnswer: !validated,
    agency: { name: "Atelier Lumière", elide: "yes" },
  };
}

/** A word she pinned as `mockups.comments` gives it (KO-809). */
interface DemoThread {
  id: string;
  number: number;
  revision: number;
  support: "phone" | "desktop";
  element: string | null;
  point: { x: number; y: number } | null;
  text: string;
  at: string;
  author: string;
  mine: boolean;
  current: boolean;
  resolved: null;
  replies: { id: string; text: string; at: string; author: string; mine: boolean }[];
}

/** Her word on S-04's button, yesterday afternoon, and Léa's answer this morning (board FinMaquettesAvis's thread). */
async function demoWords(): Promise<DemoThread[]> {
  const load = Object.values(SAMPLE)[0];
  if (!load) return [];
  const sample = await load();
  const ago = (hours: number) => new Date(Date.now() - hours * 60 * 60_000).toISOString();
  return [
    {
      id: "00000000-0000-4000-8000-000000000809",
      number: 1,
      revision: sample.S04_MOCKUP.revision,
      support: "phone",
      element: "cta",
      point: null,
      text: sample.S04_WORD,
      at: ago(19),
      author: "Marie Lefèvre",
      mine: true,
      current: true,
      resolved: null,
      replies: [
        {
          id: "00000000-0000-4000-8000-000000000819",
          text: sample.S04_ANSWER,
          at: ago(2),
          author: "Léa Martin",
          mine: false,
        },
      ],
    },
  ];
}

const NO_SCREENS = {
  shared: false,
  version: null,
  counts: { total: 0, validated: 0, toValidate: 0 },
  validatesOn: [],
  journeys: [],
};

const SENT = { at: "2027-02-04T11:00:00.000Z", by: "Awa Diallo" };
const VALIDATED_AT = "2027-02-05T10:00:00.000Z";
const CHANGE = {
  id: "00000000-0000-4000-8000-000000000703",
  text: "Le rose poudré est un peu pâle : pouvez-vous le rendre plus soutenu ?",
  at: "2027-02-05T08:30:00.000Z",
  author: "Marie Lefèvre",
  mine: true,
  open: true,
};

/** The charte of board FinDesignPropositionAcceptee, in her words: names, usages, the two fonts, the components. */
const SYSTEM = {
  colors: [
    { name: "Prune", value: "#4A2545", usage: "Repris du logo du salon" },
    { name: "Rose poudré", value: "#F3D9D6", usage: "Fonds de sélection" },
    { name: "Crème", value: "#FBF6F1", usage: "Fond des pages" },
    { name: "Or", value: "#C08A3E", usage: "Petits détails" },
    { name: "Encre", value: "#1D1B1F", usage: "Texte" },
  ],
  typography: {
    titles: { font: "Fraunces", fallback: "Georgia", weight: 400 },
    text: { font: "Inter", fallback: "system-ui", weight: 400 },
    sample: { title: "Choisissez un créneau", text: "Coupe femme · 45 min · 38 €" },
  },
  components: [
    { name: "Bouton principal", role: "L’action de l’écran" },
    { name: "Bouton secondaire", role: "Une action de plus, moins forte" },
    { name: "Champ de saisie", role: "Ce que la cliente écrit" },
    { name: "Case à cocher", role: "Accepter, recevoir un rappel" },
    { name: "Puce de jour", role: "Le jour du rendez-vous" },
    { name: "Bouton d’heure", role: "Un créneau libre" },
    { name: "Barre d’étapes", role: "Où en est la réservation" },
    { name: "Carte de prestation", role: "Une prestation, sa durée, son prix" },
  ],
};

/**
 * Answers `design.clientSystem`, `design.validateSystem`, `design.requestSystemChange`, `design.clientScreens` and the
 * Mockups module's client operations in memory; `screens-failed` fails the screens' read, so the page's error shows.
 */
export function withDemoClientDesign(host: ModuleHost, demo: ClientDesignDemo | null): ModuleHost {
  if (!demo) return host;
  const screens =
    demo === "screens" ||
    demo === "screens-failed" ||
    demo === "screen-validated" ||
    demo === "screen-failed" ||
    demo === "screen-words";
  // S-04, with her (board FinMarieEcran): validated on 6 February for `screen-validated`, or once she validates it, or
  // back with the team once she asked for a change (KO-808).
  let screenAnswer: { kind: "validated"; at: string } | { kind: "asked" } | null =
    demo === "screen-validated" ? { kind: "validated", at: SCREEN_VALIDATED_AT } : null;
  const screensRead = () => {
    const read = demoClientScreens();
    if (!screenAnswer) return read;
    const state = screenAnswer.kind === "validated" ? "validated" : "not_ready";
    const journeys = read.journeys.map((journey) => ({
      ...journey,
      screens: journey.screens.map((screen) =>
        screen.id === "S-04" ? { ...screen, state } : screen,
      ),
    }));
    const all = journeys.flatMap((journey) => journey.screens);
    return {
      ...read,
      journeys,
      counts: {
        total: all.length,
        validated: all.filter((screen) => screen.state === "validated").length,
        toValidate: all.filter((screen) => screen.state === "to_validate").length,
      },
      next: null,
    };
  };
  let validatedAt: string | null = demo === "validated" || screens ? VALIDATED_AT : null;
  // Her words on S-04 (KO-809): the board's thread for `screen-words`, none elsewhere, and those she pins.
  let words: Promise<DemoThread[]> = demo === "screen-words" ? demoWords() : Promise.resolve([]);
  let change: typeof CHANGE | null = demo === "change" ? CHANGE : null;
  const read = () => {
    const waiting = change !== null && validatedAt === null;
    return {
      state: validatedAt ? "validated" : waiting ? "change_requested" : "to_validate",
      sent: SENT,
      validated: validatedAt ? { at: validatedAt, by: "Marie Lefèvre", mine: true } : null,
      canValidate: validatedAt === null,
      canRequest: validatedAt === null && !waiting,
      agency: { name: "Atelier Lumière", elide: "yes" },
      system: SYSTEM,
      changes: change ? [change] : [],
    };
  };
  return {
    ...host,
    // The demo's refusals carry the module's key, as the server's do.
    errorOf: (error) => {
      const key = (error as { key?: unknown } | null)?.key;
      return typeof key === "string" ? { key, params: {} } : host.errorOf(error);
    },
    call: <Output>(operation: string, input: unknown) => {
      if (operation === "design.clientSystem") return Promise.resolve(read() as Output);
      if (operation === "design.clientScreens") {
        if (demo === "screens-failed") return Promise.reject(new Error("demo: unreachable"));
        return Promise.resolve((screens ? screensRead() : NO_SCREENS) as Output);
      }
      if (operation === "mockups.clientScreen") {
        if (demo === "screen-failed") return Promise.reject(new Error("demo: unreachable"));
        const { screenId } = input as { screenId: string };
        if (screenId === "S-04" && screenAnswer?.kind === "asked") {
          return Promise.reject(
            Object.assign(new Error("demo: not ready"), { key: "mockups.error.notReady" }),
          );
        }
        const at =
          screenId === "S-04" && screenAnswer?.kind === "validated" ? screenAnswer.at : null;
        return demoClientScreen(screenId, at) as Promise<Output>;
      }
      if (operation === "mockups.comments") {
        const { screenId } = input as { screenId: string };
        return words.then(
          (list) =>
            ({
              screen: screenId,
              revision: 3,
              threads: screenId === "S-04" ? list : [],
              canPin: screenAnswer === null,
              canAnswer: false,
            }) as Output,
        );
      }
      if (operation === "mockups.comment") {
        const word = input as {
          support: "phone" | "desktop";
          element?: string;
          point?: { x: number; y: number };
          text: string;
        };
        words = words.then((list) => [
          ...list,
          {
            id: `00000000-0000-4000-8000-${String(900 + list.length).padStart(12, "0")}`,
            number: list.length + 1,
            revision: 3,
            support: word.support,
            element: word.element ?? null,
            point: word.point ?? null,
            text: word.text.trim(),
            at: new Date().toISOString(),
            author: "Marie Lefèvre",
            mine: true,
            current: true,
            resolved: null,
            replies: [],
          },
        ]);
        return words.then(
          (list) =>
            ({ id: list.at(-1)?.id, number: list.length, at: new Date().toISOString() }) as Output,
        );
      }
      if (operation === "mockups.validate") {
        screenAnswer = { kind: "validated", at: new Date().toISOString() };
        return Promise.resolve({ validatedAt: screenAnswer.at } as Output);
      }
      if (operation === "mockups.requestChange") {
        screenAnswer = { kind: "asked" };
        return Promise.resolve({ id: CHANGE.id, at: new Date().toISOString() } as Output);
      }
      if (operation === "design.validateSystem") {
        validatedAt = new Date().toISOString();
        return Promise.resolve({ validatedAt } as Output);
      }
      if (operation === "design.requestSystemChange") {
        const at = new Date().toISOString();
        change = { ...CHANGE, text: (input as { text: string }).text, at };
        return Promise.resolve({ id: CHANGE.id, at } as Output);
      }
      return host.call<Output>(operation, input);
    },
  };
}
