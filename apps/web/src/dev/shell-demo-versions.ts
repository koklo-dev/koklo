import type { ModuleHost } from "@koklo/shell";

/**
 * The Versions app for /dev/shell (`?open=versions`, KO-506): `&versions=ready` the demo's framing is over and v0.1.0 is
 * ready for Marie (board FinVersionsPrete, then FinVersionsSoumettre once "Soumettre à Marie" is pressed),
 * `&versions=sent` it is with her since 7 February, four of her six groups validated (FinVersionsChezMarie,
 * FinVersionsSombre with `&theme=dark`), with her change on the Rappels that Awa answered (KO-508), `&versions=asked`
 * the same with one more request of hers on the Agenda waiting for "Répondre", `&versions=noclient` nobody has a client
 * account yet. `&versions=all` (KO-601): v0.1.0 being built, v0.2.0 in framing, v0.3.0 to frame and one idea for later
 * (boards FinParToutes, then FinParNouvelle once "Nouvelle version" is pressed); v0.3.0 holds F-031 (FinParV3), v0.2.0
 * F-029 and F-020's planned modification (FinVersionsSuivante) and "Plus tard" Marie's F-032 (FinParPlusTard, KO-602).
 * `&versions=desk` (KO-603) the same versions on the desktop, its project card following v0.1.0, or `&follow=0.2.0`
 * v0.2.0 (boards FinParMenu with the badge's menu open, FinParBureauV2, FinParSombre); picking a version in the menu
 * or the card's box follows it. `&versions=signed` (KO-605): Marie signed v0.1.0 on 9 February, v0.2.0 in framing is the
 * current version and v0.3.0 to frame (board FinVersionsSignee on v0.1.0's page). Submitting, reminding, answering and
 * opening a version answer in the demo until the page is reloaded. `&versions=changes` (KO-607): v0.1.0 live, v0.2.0 in
 * framing followed by the desktop (`&follow=0.2.0`) with three changes since v0.1.0, F-020's asked for by Marie (boards
 * FinChangements, FinChangementsF020, FinChangementsSombre); every state with v0.2.0 answers its changes the same way.
 */
export type DemoVersions =
  | "ready"
  | "sent"
  | "asked"
  | "noclient"
  | "all"
  | "desk"
  | "signed"
  | "changes"
  | "recette";

const DEMO_STATES: readonly DemoVersions[] = [
  "ready",
  "sent",
  "asked",
  "noclient",
  "all",
  "desk",
  "signed",
  "changes",
  "recette",
];

/** `?versions=` as the demo reads it; null leaves the demo's stand-in in place. */
export const versionsDemoOf = (value: string | null): DemoVersions | null =>
  DEMO_STATES.find((state) => state === value) ?? null;

/** Her change on the Rappels, answered by Awa on 8 February (boards FinMarieReponse, FinVersionsChezMarie). */
const RAPPELS = {
  id: "00000000-0000-4000-8000-000000000508",
  deliverable: "functional",
  part: "Rappels",
  item: null,
  text: "J’aimerais que le SMS commence par le prénom de la cliente.",
  at: "2027-02-08T09:10:00Z",
  author: "Marie Lefèvre",
  answer: {
    text: "Bonne idée. On l’ajoute à la version suivante pour ne pas retarder la mise en ligne.",
    at: "2027-02-08T11:20:00Z",
    by: "Awa Diallo",
  },
  answerWith: null,
};

/** Her request on the Agenda (board FinMarieChangement), waiting for the team. */
const AGENDA = {
  id: "00000000-0000-4000-8000-000000000509",
  deliverable: "functional",
  part: "Agenda du salon",
  item: null,
  text: "Les gérantes doivent pouvoir bloquer une demi-journée, pas seulement une journée entière.",
  at: "2027-02-08T15:00:00Z",
  author: "Marie Lefèvre",
  answer: null,
  answerWith: "functional.answerChange",
};

const DELIVERABLES = [
  "functional",
  "data",
  "architecture",
  "technical",
  "security",
  "design",
  "quality",
] as const;

/** The demo's framing ended on the boards' 6 February, Marie got the version on the 7th. */
const FROZEN_AT = "2027-02-06T10:00:00Z";
const SENT_AT = "2027-02-07T09:30:00Z";

function page(state: DemoVersions, sent: boolean, answer: string | null) {
  const withClient = state === "sent" || state === "asked" || sent;
  return {
    version: {
      number: "0.1.0",
      title: "Première version",
      goal: "Première version du portail : réserver, payer l’acompte, annuler, être rappelée par SMS.",
      state: withClient ? "with_client" : "framing",
      createdAt: "2027-01-12T09:00:00Z",
    },
    versions: [
      { number: "0.1.0", state: withClient ? "with_client" : "framing", current: true },
      { number: "0.2.0", state: "framing", current: false },
    ],
    steps: ["framing", "validation", "construction", "acceptance", "delivery"].map((id, index) => ({
      id,
      state: withClient
        ? index === 0
          ? "done"
          : index === 1
            ? "current"
            : "todo"
        : index === 0
          ? "current"
          : "todo",
    })),
    framing: { frozen: 6, total: 6, frozenAt: FROZEN_AT },
    contents: DELIVERABLES.map((id) => ({
      deliverable: id,
      state: id === "architecture" ? "dismissed" : "frozen",
      counts: id === "functional" ? { groups: 6, features: 28, criteria: 72 } : null,
      measures: [],
    })),
    receives: [{ id: "functional", groups: 6, features: 28 }],
    blockers: withClient ? ["submitted"] : state === "noclient" ? ["noClient"] : [],
    toReview: 0,
    client:
      state === "noclient"
        ? null
        : { name: "Marie Lefèvre", firstName: "Marie", company: "Salon Lumière" },
    submission: withClient
      ? {
          at: sent ? new Date().toISOString() : SENT_AT,
          by: "Awa Diallo",
          note: "",
          remindedAt: null,
          remindable: !sent,
        }
      : null,
    progress: withClient ? [{ part: "functional", validated: sent ? 0 : 4, total: 6 }] : [],
    changes:
      withClient && !sent
        ? [
            RAPPELS,
            ...(state === "asked"
              ? [
                  answer === null
                    ? AGENDA
                    : {
                        ...AGENDA,
                        answer: { text: answer, at: new Date().toISOString(), by: "Awa Diallo" },
                        answerWith: null,
                      },
                ]
              : []),
          ]
        : [],
    canManage: true,
    signature: null,
    handTag: null,
  };
}

type DemoLine = {
  readonly number: string;
  readonly state: string;
  readonly content: { planned: number; features: number; deliverables: number };
  readonly goal?: string;
  /** When it was opened; the demo's 1 February when left out. */
  readonly createdAt?: string;
};

/** The versions of `?versions=all` (board FinParToutes): v0.1.0 being built, v0.2.0 in framing, v0.3.0 to frame. */
const ALL: readonly DemoLine[] = [
  {
    number: "0.1.0",
    state: "construction",
    content: { planned: 28, features: 28, deliverables: 6 },
  },
  {
    number: "0.2.0",
    state: "framing",
    content: { planned: 2, features: 30, deliverables: 0 },
    goal: "Elle reprend ce qui a été gardé pour plus tard, et les demandes de Marie.",
    createdAt: "2027-02-02T09:00:00Z",
  },
  {
    number: "0.3.0",
    state: "ideas",
    content: { planned: 1, features: 31, deliverables: 0 },
    createdAt: "2027-02-20T09:00:00Z",
  },
];

/** The versions of `?versions=desk` (boards FinParBureauV2, FinParMenu): v0.2.0 says what it brings. */
const DESK: readonly DemoLine[] = ALL.map((line) =>
  line.number === "0.2.0"
    ? { ...line, goal: "La fidélité et le prénom dans le SMS, demandé par Marie." }
    : line,
);

/** The versions of `?versions=recette` (board FinBureauRecette, KO-1012): v0.1.0 in acceptance, campaign R-1 open. */
const RECETTE: readonly DemoLine[] = DESK.map((line) =>
  line.number === "0.1.0" ? { ...line, state: "acceptance" } : line,
);

/** The versions of `?versions=signed` (board FinVersionsSignee): v0.1.0 signed by Marie, so v0.2.0 is the current one. */
const SIGNED: readonly DemoLine[] = ALL.map((line) =>
  line.number === "0.1.0" ? { ...line, state: "validated" } : line,
);

/** The versions of `?versions=changes` (board FinChangements): v0.1.0 live, v0.2.0 in framing, v0.3.0 to frame. */
const LIVE: readonly DemoLine[] = ALL.map((line) =>
  line.number === "0.1.0" ? { ...line, state: "delivered" } : line,
);

const lineOfDiff = (id: string, mark: "same" | "removed" | "added", text: string) => ({
  id,
  text,
  mark,
});

/**
 * S-11's mockup on the phone (390 px), the SMS the salon sends the day before: its sender and hour, then the message
 * in its bubble, at the board's proportions (the board draws the phone's page 222 px wide).
 */
function smsMockup(revision: number, text: string) {
  return {
    support: "phone" as const,
    width: 390,
    address: null,
    revision,
    html: `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><style>
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; }
body { background: #f2f2f4; color: #1d1b1f; font-family: "Inter", system-ui, sans-serif; padding: 40px 30px; }
header { text-align: center; font-size: 18px; color: #6b6870; margin-bottom: 22px; }
p { margin: 0; background: #ffffff; border-radius: 18px; padding: 18px 21px; font-size: 22px; line-height: 1.5; }
</style></head><body>
<header data-k="sms-sender">Salon Lumière · hier 18:00</header>
<p data-k="sms-text">${text}</p>
</body></html>`,
  };
}

/**
 * The changes of v0.2.0 since v0.1.0 (boards FinChangements, FinChangementsF020, FinChangementsS11): the Functional
 * spec's three, and S-11 whose mockup changed (KO-810).
 */
const CHANGES = [
  {
    deliverable: "functional",
    id: "F-029",
    title: "Gagner des points de fidélité",
    part: { id: "fidelite", title: "Fidélité" },
    change: "new",
    what: { unit: "criterion", changed: 3, of: 3, fields: [] },
    before: null,
    after: [
      lineOfDiff("C1", "added", "Chaque rendez-vous honoré rapporte des points."),
      lineOfDiff("C2", "added", "La cliente voit ses points dans son espace."),
      lineOfDiff("C3", "added", "Cent points offrent une remise sur la prestation suivante."),
    ],
    requested: null,
    open: { app: "functional", path: "/feature/F-029?at=0.2.0" },
  },
  {
    deliverable: "functional",
    id: "F-020",
    title: "Recevoir un rappel par SMS la veille",
    part: { id: "rappels", title: "Rappels" },
    change: "modified",
    what: { unit: "criterion", changed: 1, of: 3, fields: [] },
    before: [
      lineOfDiff("C1", "same", "Le SMS part la veille à 18 h."),
      lineOfDiff("C2", "removed", "Le SMS rappelle l’heure et le nom du salon."),
      lineOfDiff("C3", "same", "Un lien permet d’annuler jusqu’à 2 h avant."),
    ],
    after: [
      lineOfDiff("C1", "same", "Le SMS part la veille à 18 h."),
      lineOfDiff(
        "C2",
        "added",
        "Le SMS commence par le prénom de la cliente, puis l’heure et le nom du salon.",
      ),
      lineOfDiff("C3", "same", "Un lien permet d’annuler jusqu’à 2 h avant."),
    ],
    requested: { by: "Marie Lefèvre", at: "2027-02-08T10:00:00Z" },
    open: { app: "functional", path: "/feature/F-020?at=0.2.0" },
  },
  {
    deliverable: "functional",
    id: "F-030",
    title: "Choisir le montant de l’acompte",
    part: { id: "paiement", title: "Paiement de l’acompte" },
    change: "new",
    what: { unit: "criterion", changed: 2, of: 2, fields: [] },
    before: null,
    after: [
      lineOfDiff("C1", "added", "Le salon choisit l’acompte par prestation."),
      lineOfDiff("C2", "added", "La cliente voit le montant avant de payer."),
    ],
    requested: null,
    open: { app: "functional", path: "/feature/F-030?at=0.2.0" },
  },
  {
    deliverable: "design",
    id: "S-11",
    title: "SMS de rappel",
    part: { id: "P-apres", title: "Après la réservation" },
    change: "modified",
    what: { unit: "feature", changed: 0, of: 1, fields: ["mockup"] },
    before: [lineOfDiff("F-020", "same", "F-020 · Recevoir un rappel par SMS la veille")],
    after: [lineOfDiff("F-020", "same", "F-020 · Recevoir un rappel par SMS la veille")],
    requested: null,
    open: { app: "design", path: "/screen/S-11?at=0.2.0" },
    // Board FinChangementsS11 (KO-810): the SMS as v0.1.0 sends it, then with the client's first name first.
    mockup: {
      before: smsMockup(
        2,
        "Rappel : rendez-vous demain à 10 h 30 au Salon Lumière. Annuler : salon-lumiere.fr/a/8F2",
      ),
      after: smsMockup(
        3,
        "<strong>Bonjour Inès</strong>, rendez-vous demain à 10 h 30 au Salon Lumière. Annuler : salon-lumiere.fr/a/8F2",
      ),
    },
  },
] as const;

/** `versions.diff` of the demo: v0.2.0's changes since v0.1.0, as v0.1.0 stands in the state shown. */
function diffOf(lines: ReturnType<typeof list>) {
  const from = lines.versions.find((line) => line.number === "0.1.0");
  return {
    from: { number: "0.1.0", state: from?.state ?? "construction" },
    to: { number: "0.2.0", state: "framing" },
    changes: CHANGES,
    counts: { new: 2, modified: 2, retired: 0, deliverables: 2 },
  };
}

/** Marie signed on the boards' 9 February; the worker has set the tag on the repository since (KO-606). */
const SIGNATURE = {
  at: "2027-02-09T10:00:00Z",
  by: "Marie Lefèvre",
  fingerprint: "5d1f0c3a9b7e44c2a8f61d0e7b93c5a2f4e8d6b1c0a9f7e3d2b5c4a6e8f0d1b2",
  tag: {
    name: "spec-v0.1.0",
    state: "set",
    sha: "8c1e2f4a6b9d0c3e5f7a9b1d3c5e7f9a0b2c4d6e",
    reason: null,
  },
};

/** The demo's idea was published on the boards' 2 February. */
const PROJECT = { name: "Portail de réservation", ideaPublishedAt: "2027-02-02T10:00:00Z" };

const STEP_IDS = ["framing", "validation", "construction", "acceptance", "delivery"] as const;
const STEP_INDEX: Readonly<Record<string, number>> = {
  ideas: 0,
  framing: 0,
  with_client: 1,
  construction: 2,
  acceptance: 3,
};

/** The page of a version of `?versions=signed`: v0.1.0 signed by Marie (FinVersionsSignee), the others beside it. */
function signedPage(lines: ReturnType<typeof list>, asked: string | undefined) {
  if (asked !== "0.1.0") return pageIn(lines, asked ?? "0.2.0");
  const base = page("ready", false, null);
  return {
    ...base,
    version: { ...base.version, state: "validated" },
    versions: lines.versions.map(({ number, state, current }) => ({ number, state, current })),
    steps: STEP_IDS.map((id, index) => ({
      id,
      state: index < 2 ? "done" : index === 2 ? "current" : "todo",
    })),
    blockers: ["submitted"],
    submission: {
      at: SENT_AT,
      by: "Awa Diallo",
      note: "",
      remindedAt: null,
      remindable: false,
    },
    progress: [],
    changes: [],
    project: PROJECT,
    signature: SIGNATURE,
    handTag: null,
  };
}

/** A version's page on the desktop of `?versions=desk`: its steps and framing as its state says them. */
function deskPage(lines: ReturnType<typeof list>, asked: string | undefined) {
  const base = pageIn(lines, asked);
  const line = lines.versions.find((found) => found.number === base.version.number);
  const at = STEP_INDEX[line?.state ?? "framing"] ?? 0;
  const framed = (line?.content.deliverables ?? 0) > 0;
  return {
    ...base,
    steps: STEP_IDS.map((id, index) => ({
      id,
      state: index < at ? "done" : index === at ? "current" : "todo",
    })),
    framing: framed ? base.framing : { frozen: 0, total: 6, frozenAt: null },
    // In acceptance (`?versions=recette`), Marie's signature of 9 February says when its validation ended (KO-1012).
    ...(line?.state === "acceptance" ? { signature: SIGNATURE } : {}),
  };
}

/**
 * `framing.overview` of `?versions=desk`: v0.1.0 signed and framed, v0.2.0 with F-029 and F-020's planned
 * modification still to frame (board FinParBureauV2's "À décider").
 */
function deskOverview(version: string | undefined) {
  const next = version === "0.2.0" || version === "0.3.0";
  const deliverables = [
    "functional",
    "data",
    "architecture",
    "technical",
    "security",
    "design",
    "quality",
    "versions",
  ].map((id) => ({
    id,
    state: next ? "todo" : id === "architecture" ? "dismissed" : "frozen",
    suggested: false,
  }));
  return {
    version: {
      number: version ?? "0.1.0",
      state: next ? (version === "0.2.0" ? "framing" : "ideas") : "construction",
      signed: !next,
    },
    deliverables,
    frozen: next ? 0 : 6,
    total: next ? 7 : 6,
    submittable: false,
    canManage: true,
    client: "Marie",
    toReview: 0,
    functional: next ? null : { groups: 6, features: 28, criteria: 72 },
    toFrame: version === "0.2.0" ? ["F-029", "F-020"] : version === "0.3.0" ? ["F-031"] : [],
  };
}

const element = (
  id: string,
  title: string,
  origin: Record<string, unknown>,
  more: Record<string, unknown> = {},
) => ({
  deliverable: "functional",
  id,
  title,
  change: "new",
  origin,
  state: "toFrame",
  open: { app: "functional", path: `/feature/${id}` },
  ...more,
});

/** `versions.elements` of `?versions=all`: the boards FinParV3, FinVersionsSuivante and FinParPlusTard. */
const ELEMENTS: Readonly<Record<string, readonly unknown[]>> = {
  "0.3.0": [
    element("F-031", "Payer en plusieurs fois", {
      kind: "noted",
      by: "Awa",
      at: "2027-02-20T10:00:00Z",
    }),
  ],
  "0.2.0": [
    element("F-029", "Gagner des points de fidélité", {
      kind: "idea",
      page: "perimetre",
      kept: true,
    }),
    element(
      "F-020",
      "Le SMS commence par le prénom de la cliente",
      { kind: "requested", by: "Marie", at: "2027-02-08T10:00:00Z" },
      { change: "modified" },
    ),
  ],
  later: [
    element(
      "F-032",
      "Offrir une carte cadeau",
      { kind: "client", by: "Marie", at: "2027-02-12T10:00:00Z" },
      { state: "unplanned" },
    ),
  ],
};

const lineOf = (line: DemoLine, index: number) => ({
  id: `00000000-0000-4000-8000-00000000060${index}`,
  number: line.number,
  title: "",
  goal: line.goal ?? "",
  state: line.state,
  current: index === 0,
  createdAt: line.createdAt ?? "2027-02-01T09:00:00Z",
  content: line.content,
});

/** `versions.list` as the demo answers it: the boards' versions, or v0.1.0 and v0.2.0 of the sprint 5 states. */
function list(state: DemoVersions, sent: boolean, opened: readonly DemoLine[], followed = "0.1.0") {
  const first = page(state, sent, null).version.state;
  const lines: readonly DemoLine[] =
    state === "all"
      ? [...ALL, ...opened]
      : state === "changes"
        ? [...LIVE, ...opened]
        : state === "signed"
          ? [...SIGNED, ...opened]
          : state === "desk"
            ? [...DESK, ...opened]
            : state === "recette"
              ? [...RECETTE, ...opened]
              : [
                  {
                    number: "0.1.0",
                    state: first,
                    content: { planned: 28, features: 28, deliverables: 6 },
                  },
                  {
                    number: "0.2.0",
                    state: "framing",
                    content: { planned: 2, features: 30, deliverables: 0 },
                  },
                ];
  const highest = lines.at(-1)?.number.split(".").map(Number) ?? [0, 0, 0];
  // Once v0.1.0 is signed, the current version is the lowest unsigned one: v0.2.0.
  const current = lines.find((line) => line.state !== "validated")?.number;
  return {
    versions: lines
      .map(lineOf)
      .map((line) => (state === "signed" ? { ...line, current: line.number === current } : line)),
    later: 1,
    proposed: `${highest[0]}.${(highest[1] ?? 0) + 1}.0`,
    client: state === "noclient" ? null : "Marie",
    canManage: true,
    followed,
  };
}

/** The page of a version of `?versions=all`: the sprint 5 page, with the asked version's number and state. */
function pageIn(lines: ReturnType<typeof list>, asked: string | undefined) {
  const base = page("ready", false, null);
  const line = lines.versions.find((found) => found.number === asked) ?? lines.versions[0];
  return {
    ...base,
    version: {
      number: line?.number ?? "0.1.0",
      title: "",
      goal: line?.goal ?? "",
      state: line?.state,
      createdAt: line?.createdAt,
    },
    versions: lines.versions.map(({ number, state, current }) => ({ number, state, current })),
    blockers: line?.state === "construction" ? ["submitted"] : ["notFrozen"],
    project: PROJECT,
  };
}

/** The version the desktop of `?versions=desk` follows, and what follows another (KO-603). */
export interface DemoFollow {
  readonly followed: string;
  onFollow(version: string): void;
}

/** `versions.list` of `?versions=desk`, as the badge's menu and the Versions tile read it in the demo. */
export const deskVersionsOf = (followed: string, state: "desk" | "recette" = "desk") =>
  list(state, false, [], followed);

/** The host given, answering the Versions module's operations from the demo. */
export function withDemoVersions(
  host: ModuleHost,
  state: DemoVersions | null,
  follow?: DemoFollow,
): ModuleHost {
  if (!state) return host;
  const followed = follow?.followed ?? "0.1.0";
  let sent = false;
  let reminded = false;
  let answer: string | null = null;
  const opened: DemoLine[] = [];
  return {
    ...host,
    ...(state === "desk" || state === "changes" || state === "recette"
      ? { version: followed }
      : {}),
    call: <Output>(operation: string, input: unknown) => {
      if (operation === "versions.list")
        return Promise.resolve(list(state, sent, opened, followed) as Output);
      if ((state === "desk" || state === "recette") && operation === "framing.overview") {
        const asked = (input as { version?: string }).version;
        return Promise.resolve(deskOverview(asked) as Output);
      }
      if (operation === "versions.get" && (state === "desk" || state === "recette")) {
        const asked = (input as { version?: string }).version;
        return Promise.resolve(deskPage(list(state, sent, opened, followed), asked) as Output);
      }
      if (operation === "versions.create") {
        const { number, goal } = input as { number: string; goal: string };
        const line = {
          number,
          state: "ideas",
          goal,
          content: { planned: 0, features: 31, deliverables: 0 },
        };
        opened.push(line);
        return Promise.resolve(lineOf(line, ALL.length + opened.length - 1) as Output);
      }
      if (operation === "versions.get" && state === "signed") {
        const asked = (input as { version?: string }).version;
        return Promise.resolve(signedPage(list(state, sent, opened), asked) as Output);
      }
      if (operation === "versions.get" && (state === "all" || state === "changes")) {
        const asked = (input as { version?: string }).version;
        return Promise.resolve(pageIn(list(state, sent, opened), asked) as Output);
      }
      if (operation === "versions.get")
        return Promise.resolve({ ...page(state, sent, answer), project: PROJECT } as Output);
      if (operation === "versions.elements") {
        const asked = (input as { version: string | null }).version;
        const elements =
          state === "all" ||
          state === "desk" ||
          state === "recette" ||
          state === "signed" ||
          state === "changes"
            ? (ELEMENTS[asked ?? "later"] ?? [])
            : [];
        return Promise.resolve({ version: asked, elements } as Output);
      }
      if (operation === "versions.diff") {
        return Promise.resolve(diffOf(list(state, sent, opened, followed)) as Output);
      }
      if (operation === "versions.follow") {
        const version = (input as { version: string | null }).version ?? "0.1.0";
        follow?.onFollow(version);
        return Promise.resolve({ version, current: version === "0.1.0" } as Output);
      }
      if (operation === "functional.answerChange") {
        answer = (input as { text: string }).text.trim();
        const at = new Date().toISOString();
        return Promise.resolve({
          id: AGENDA.id,
          group: { id: "agenda", title: AGENDA.part },
          at,
        } as Output);
      }
      if (operation === "versions.submit") {
        sent = true;
        const at = new Date().toISOString();
        return Promise.resolve({ version: "0.1.0", state: "with_client", at } as Output);
      }
      if (operation === "versions.remind") {
        if (reminded) return Promise.reject(new Error("versions.error.remindedToday"));
        reminded = true;
        const at = new Date().toISOString();
        return Promise.resolve({ version: "0.1.0", state: "with_client", at } as Output);
      }
      return host.call<Output>(operation, input);
    },
  };
}
