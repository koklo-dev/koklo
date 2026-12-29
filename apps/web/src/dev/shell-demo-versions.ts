import type { ModuleHost } from "@koklo/shell";

/**
 * The Versions app for /dev/shell (`?open=versions`, KO-506): `&versions=ready` the demo's framing is over and v0.1.0 is
 * ready for Marie (board FinVersionsPrete, then FinVersionsSoumettre once "Soumettre à Marie" is pressed),
 * `&versions=sent` it is with her since 7 February, four of her six groups validated (FinVersionsChezMarie,
 * FinVersionsSombre with `&theme=dark`), with her change on the Rappels that Awa answered (KO-508), `&versions=asked`
 * the same with one more request of hers on the Agenda waiting for "Répondre", `&versions=noclient` nobody has a client
 * account yet. `&versions=all` (KO-601): v0.1.0 being built, v0.2.0 in framing, v0.3.0 to frame and one idea for later
 * (boards FinParToutes, then FinParNouvelle once "Nouvelle version" is pressed). Submitting, reminding, answering and
 * opening a version answer in the demo until the page is reloaded.
 */
export type DemoVersions = "ready" | "sent" | "asked" | "noclient" | "all";

const DEMO_STATES: readonly DemoVersions[] = ["ready", "sent", "asked", "noclient", "all"];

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
  };
}

type DemoLine = {
  readonly number: string;
  readonly state: string;
  readonly content: { planned: number; features: number; deliverables: number };
  readonly goal?: string;
};

/** The versions of `?versions=all` (board FinParToutes): v0.1.0 being built, v0.2.0 in framing, v0.3.0 to frame. */
const ALL: readonly DemoLine[] = [
  {
    number: "0.1.0",
    state: "construction",
    content: { planned: 28, features: 28, deliverables: 6 },
  },
  { number: "0.2.0", state: "framing", content: { planned: 2, features: 30, deliverables: 0 } },
  { number: "0.3.0", state: "ideas", content: { planned: 1, features: 31, deliverables: 0 } },
];

const lineOf = (line: DemoLine, index: number) => ({
  id: `00000000-0000-4000-8000-00000000060${index}`,
  number: line.number,
  title: "",
  goal: line.goal ?? "",
  state: line.state,
  current: index === 0,
  createdAt: "2027-02-01T09:00:00Z",
  content: line.content,
});

/** `versions.list` as the demo answers it: the boards' versions, or v0.1.0 and v0.2.0 of the sprint 5 states. */
function list(state: DemoVersions, sent: boolean, opened: readonly DemoLine[]) {
  const first = page(state, sent, null).version.state;
  const lines: readonly DemoLine[] =
    state === "all"
      ? [...ALL, ...opened]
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
  return {
    versions: lines.map(lineOf),
    later: 1,
    proposed: `${highest[0]}.${(highest[1] ?? 0) + 1}.0`,
    client: state === "noclient" ? null : "Marie",
    canManage: true,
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
    },
    versions: lines.versions.map(({ number, state, current }) => ({ number, state, current })),
    blockers: line?.state === "construction" ? ["submitted"] : ["notFrozen"],
  };
}

/** The host given, answering the Versions module's operations from the demo. */
export function withDemoVersions(host: ModuleHost, state: DemoVersions | null): ModuleHost {
  if (!state) return host;
  let sent = false;
  let reminded = false;
  let answer: string | null = null;
  const opened: DemoLine[] = [];
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) => {
      if (operation === "versions.list")
        return Promise.resolve(list(state, sent, opened) as Output);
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
      if (operation === "versions.get" && state === "all") {
        const asked = (input as { version?: string }).version;
        return Promise.resolve(pageIn(list(state, sent, opened), asked) as Output);
      }
      if (operation === "versions.get") return Promise.resolve(page(state, sent, answer) as Output);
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
