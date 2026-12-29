import type { ModuleHost } from "@koklo/shell";

/**
 * The Versions app for /dev/shell (`?open=versions`, KO-506): `&versions=ready` the demo's framing is over and v0.1.0 is
 * ready for Marie (board FinVersionsPrete, then FinVersionsSoumettre once "Soumettre à Marie" is pressed),
 * `&versions=sent` it is with her since 7 February, four of her six groups validated (FinVersionsChezMarie,
 * FinVersionsSombre with `&theme=dark`), with her change on the Rappels that Awa answered (KO-508), `&versions=asked`
 * the same with one more request of hers on the Agenda waiting for "Répondre", `&versions=noclient` nobody has a client
 * account yet. Submitting, reminding and answering answer in the demo until the page is reloaded.
 */
export type DemoVersions = "ready" | "sent" | "asked" | "noclient";

/** `?versions=` as the demo reads it; null leaves the demo's stand-in in place. */
export const versionsDemoOf = (value: string | null): DemoVersions | null =>
  value === "ready" || value === "sent" || value === "asked" || value === "noclient" ? value : null;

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

/** The host given, answering the Versions module's operations from the demo. */
export function withDemoVersions(host: ModuleHost, state: DemoVersions | null): ModuleHost {
  if (!state) return host;
  let sent = false;
  let reminded = false;
  let answer: string | null = null;
  return {
    ...host,
    call: <Output>(operation: string, input: unknown) => {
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
