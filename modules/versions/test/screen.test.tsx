// @vitest-environment jsdom
import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VersionPage } from "../koklo.module.ts";
import VersionsScreen from "../src/ui/app/versions-screen.tsx";

// The host is the app's: the window reads it with `useModuleHost`, which the test answers with its own.
let current: ModuleHost;
// The apps on the desktop: the Tickets app only where a test turns it on (KO-901).
const apps = new Set<string>();
const shell = { openApp: vi.fn(), openPanel: vi.fn(), hasApp: (key: string) => apps.has(key) };
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
  useShell: () => shell,
}));

afterEach(() => {
  cleanup();
  shell.openApp.mockClear();
  apps.clear();
});

const DELIVERABLES = [
  "functional",
  "data",
  "architecture",
  "technical",
  "security",
  "design",
  "quality",
] as const;

type Kind = "notFrozen" | "toReview" | "reviewHidden" | "ready" | "noClient" | "sent";

const BLOCKERS = {
  notFrozen: ["notFrozen"],
  toReview: ["toReview"],
  reviewHidden: ["reviewHidden"],
  ready: [],
  noClient: ["noClient"],
  sent: ["submitted"],
} as const satisfies Record<Kind, readonly string[]>;

const STEPS_SENT = ["done", "current", "todo", "todo", "todo"] as const;
const STEPS_FRAMING = ["current", "todo", "todo", "todo", "todo"] as const;

/** The page as `versions.get` gives it, for each state the ticket names. */
function pageOf(kind: Kind, canManage = true): VersionPage {
  const sent = kind === "sent";
  const frozen = kind !== "notFrozen";
  const state = sent ? "with_client" : "framing";
  return {
    version: {
      number: "0.1.0",
      title: "Première version",
      goal: "Réserver en ligne.",
      state,
      createdAt: "2027-01-20T09:00:00Z",
    },
    versions: [
      { number: "0.1.0", state, current: true },
      { number: "0.2.0", state: "framing", current: false },
    ],
    steps: ["framing", "validation", "construction", "acceptance", "delivery"].map((id, index) => ({
      id,
      state: (sent ? STEPS_SENT : STEPS_FRAMING)[index],
    })),
    framing: { frozen: frozen ? 6 : 3, total: 6, frozenAt: frozen ? "2027-02-06T10:00:00Z" : null },
    contents: DELIVERABLES.map((id) => ({
      deliverable: id,
      state:
        id === "architecture"
          ? "dismissed"
          : id === "functional" && !frozen
            ? "in_progress"
            : "frozen",
      counts: id === "functional" ? { groups: 6, features: 28, criteria: 72 } : null,
      // What the Data module says it holds (KO-1302).
      measures:
        id === "data"
          ? [
              { unit: "table" as const, count: 6 },
              { unit: "field" as const, count: 31 },
            ]
          : [],
    })),
    receives: [{ id: "functional", groups: 6, features: 28 }],
    blockers: [...BLOCKERS[kind]],
    toReview: kind === "toReview" ? 2 : 0,
    client:
      kind === "noClient"
        ? null
        : { name: "Marie Lefèvre", firstName: "Marie", company: "Salon Lumière" },
    submission: sent
      ? {
          at: "2027-02-07T09:30:00Z",
          by: "Awa Diallo",
          note: "",
          remindedAt: null,
          remindable: true,
        }
      : null,
    progress: sent ? [{ part: "functional", validated: 4, total: 6 }] : [],
    changes: [],
    canManage,
    project: { name: "Portail de réservation", ideaPublishedAt: "2027-02-02T10:00:00Z" },
    signature: null,
    handTag: null,
  } as VersionPage;
}

const SENT = { version: "0.1.0", state: "with_client", at: "2027-02-07T09:30:00Z" };

function open(
  read: () => Promise<VersionPage>,
  answers: Record<string, (input: unknown) => Promise<unknown>> = {},
) {
  const call = vi.fn((operation: string, input: unknown) =>
    operation === "versions.get"
      ? read()
      : (answers[operation]?.(input) ?? Promise.reject(new Error())),
  );
  const changed = vi.fn();
  current = {
    projectId: "p1",
    call,
    can: () => true,
    changed,
    onChanged: () => () => undefined,
    // The API's refusals carry a catalog key; the host turns it into the person's words.
    proposalErrorText: (error: unknown) =>
      error instanceof Error && error.message === "versions.error.remindedToday"
        ? "Une relance est déjà partie aujourd’hui. Vous pourrez relancer demain."
        : null,
  } as unknown as ModuleHost;
  const view = render(
    <FormatProvider locale="fr-FR" timeZone="Africa/Lome">
      <VersionsScreen appKey="versions" path="/" params={{}} navigate={() => undefined} />
    </FormatProvider>,
  );
  return { call, changed, view, user: userEvent.setup() };
}

async function a11y(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((violation) => violation.id)).toEqual([]);
}

const heading = (name: string | RegExp) => screen.findByRole("heading", { name });

/** The page of a version in another state, its last submission kept or not. */
function inState(
  kind: Kind,
  state: VersionPage["version"]["state"],
  submitted: boolean,
): VersionPage {
  const page = pageOf(kind);
  return {
    ...page,
    version: { ...page.version, state },
    submission: submitted ? pageOf("sent").submission : null,
    // The API counts her progress from her submission only.
    progress: submitted ? page.progress : [],
  };
}

const CARD_TITLES = /prête pour|^Chez /i;

describe("the version page (board FinVersionsPrete)", () => {
  it("shows the version, its state, its steps, what Marie will receive and its content", async () => {
    const { call, view } = open(async () => pageOf("ready"));
    expect(screen.getByText("Chargement de la version…")).toBeDefined();
    const title = await heading("Version 0.1.0");
    expect(call).toHaveBeenCalledWith("versions.get", { projectId: "p1" });
    expect(title.parentElement?.textContent).toBe("Version 0.1.0en cadrage");
    const steps = screen.getByRole("list", { name: "Étapes de v0.1.0" });
    expect(
      within(steps)
        .getAllByRole("listitem")
        .map((step) => step.getAttribute("aria-current")),
    ).toEqual(["step", null, null, null, null]);
    expect(within(steps).getByText("6 figés · prête")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Prête pour Marie" })).toBeDefined();
    expect(
      screen.getByText("6 groupes, 28 fonctionnalités, à valider groupe par groupe"),
    ).toBeDefined();
    const table = screen.getByRole("table", { name: "Contenu de v0.1.0" });
    expect(within(table).getAllByRole("row")).toHaveLength(8);
    expect(within(table).getAllByRole("row")[1]?.textContent).toMatch(
      /^Fonctionnel · 6 groupes · 28 fonctionnalités · 72 critères\s*Figé/,
    );
    expect(within(table).getAllByRole("row")[2]?.textContent).toMatch(
      /^Données · 6 tables · 31 champs\s*Figé/,
    );
    await a11y(view.container);
  });

  it("opens a deliverable's window from its row", async () => {
    const { user } = open(async () => pageOf("ready"));
    await heading("Version 0.1.0");
    const table = screen.getByRole("table", { name: "Contenu de v0.1.0" });
    const rows = within(table).getAllByRole("button");
    await user.click(rows[0] as HTMLElement);
    await user.click(rows[1] as HTMLElement);
    expect(shell.openApp.mock.calls.map(([app]) => app)).toEqual(["functional", "framing.data"]);
  });

  it("says what keeps it while the Functional spec is not frozen, and opens it", async () => {
    const { user } = open(async () => pageOf("notFrozen"));
    await heading("Pas encore prête pour Marie");
    expect(screen.getByText("3 sur 6 figés")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Soumettre à Marie" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ouvrir le Fonctionnel" }));
    expect(shell.openApp).toHaveBeenCalledWith("functional");
  });

  it("sends to the Review while Koklo's proposals wait there", async () => {
    const { user } = open(async () => pageOf("toReview"));
    await heading("Pas encore prête pour Marie");
    expect(screen.getByText("2 propositions de Koklo attendent dans Relecture.")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Ouvrir la Relecture" }));
    expect(shell.openApp).toHaveBeenCalledWith("review");
  });

  it("invites the client when the project has no client account", async () => {
    const { user } = open(async () => pageOf("noClient"));
    await heading("Prête pour votre client");
    expect(screen.queryByRole("button", { name: /^Soumettre/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Inviter votre client" }));
    expect(shell.openApp).toHaveBeenCalledWith("project-info", "/people");
  });

  it("says some proposals are hidden from the person, with nothing to open", async () => {
    open(async () => pageOf("reviewHidden"));
    await heading("Pas encore prête pour Marie");
    expect(
      screen.getByText(
        "Certaines propositions de Koklo vous sont masquées dans Relecture : quelqu’un qui peut tout relire doit soumettre la version.",
      ),
    ).toBeDefined();
    expect(screen.queryByRole("button", { name: /^Ouvrir (le|la) / })).toBeNull();
  });

  it("offers to submit again once Marie asked for changes, her last submission kept", async () => {
    open(async () => inState("ready", "changes_requested", true));
    await heading("Prête pour Marie");
    expect(screen.getByRole("button", { name: "Soumettre à Marie" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: /^Chez Marie/ })).toBeNull();
  });

  it("has no card once the version is past her validation with no signature stored", async () => {
    for (const [state, submitted] of [
      ["validated", true],
      ["construction", false],
      ["delivered", false],
    ] as const) {
      open(async () => inState("sent", state, submitted));
      await heading("Version 0.1.0");
      expect(screen.queryByRole("heading", { name: CARD_TITLES })).toBeNull();
      expect(screen.queryByRole("button", { name: /^Ouvrir (le|la) / })).toBeNull();
      cleanup();
    }
  });

  it("leaves the button out for someone who may not submit", async () => {
    open(async () => pageOf("ready", false));
    await heading("Prête pour Marie");
    expect(screen.queryByRole("button", { name: "Soumettre à Marie" })).toBeNull();
  });

  it("says when the page could not be read, and reads it again", async () => {
    let fails = true;
    const { user } = open(async () => {
      if (fails) throw new Error("down");
      return pageOf("ready");
    });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "La version n’a pas pu être chargée.",
    );
    fails = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await heading("Version 0.1.0");
  });
});

describe("submitting to Marie (board FinVersionsSoumettre)", () => {
  it("names her, says nothing waits, writes a word for her, then sends it with the note", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    const { call, changed, user, view } = open(async () => pageOf("ready"), {
      "versions.submit": () => new Promise((done) => (resolve = done)),
    });
    await heading("Version 0.1.0");
    await user.click(screen.getByRole("button", { name: "Soumettre à Marie" }));
    const dialog = await screen.findByRole("dialog", { name: "Soumettre v0.1.0 à Marie" });
    expect(within(dialog).getByText("Marie Lefèvre · Salon Lumière")).toBeDefined();
    expect(within(dialog).getByText("Tout est relu, rien n’attend dans Relecture.")).toBeDefined();
    const word = within(dialog).getByLabelText("Un mot pour Marie") as HTMLTextAreaElement;
    expect(word.value).toMatch(/^Bonjour Marie, voici la première version de votre projet\./);
    await a11y(view.container);
    await user.clear(word);
    await user.type(word, "À vous, Marie.");
    await user.click(within(dialog).getByRole("button", { name: "Soumettre à Marie" }));
    // Sending: the buttons wait, once.
    const sending = within(dialog).getByRole("button", { name: "Envoi en cours…" });
    expect(sending.hasAttribute("disabled")).toBe(true);
    expect(call).toHaveBeenCalledWith("versions.submit", {
      projectId: "p1",
      version: "0.1.0",
      note: "À vous, Marie.",
    });
    resolve(SENT);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(changed).toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe(
      "v0.1.0 est chez Marie : l’e-mail est parti.",
    );
  });

  it("keeps the dialog and the note when it fails, and says why", async () => {
    const { user } = open(async () => pageOf("ready"), {
      "versions.submit": () => Promise.reject(new Error("network")),
    });
    await heading("Version 0.1.0");
    await user.click(screen.getByRole("button", { name: "Soumettre à Marie" }));
    const dialog = await screen.findByRole("dialog");
    const word = within(dialog).getByLabelText("Un mot pour Marie") as HTMLTextAreaElement;
    await user.type(word, " Merci.");
    await user.click(within(dialog).getByRole("button", { name: "Soumettre à Marie" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "La version n’a pas pu être soumise. Réessayez dans un instant.",
    );
    expect(word.value).toMatch(/Merci\.$/);
  });

  it("writes the word again once cancelled", async () => {
    const { user } = open(async () => pageOf("ready"));
    await heading("Version 0.1.0");
    await user.click(screen.getByRole("button", { name: "Soumettre à Marie" }));
    let dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Un mot pour Marie"), " Ajout.");
    await user.click(within(dialog).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Soumettre à Marie" }));
    dialog = await screen.findByRole("dialog");
    expect(
      (within(dialog).getByLabelText("Un mot pour Marie") as HTMLTextAreaElement).value,
    ).not.toContain("Ajout.");
  });
});

describe("with Marie (board FinVersionsChezMarie)", () => {
  it("says since when, how far she got, and reminds her", async () => {
    const { call, user, view } = open(async () => pageOf("sent"), {
      "versions.remind": async () => SENT,
    });
    await heading("Chez Marie depuis le 7 févr.");
    const title = screen.getByRole("heading", { name: "Version 0.1.0" });
    expect(title.parentElement?.textContent).toBe("Version 0.1.0à valider");
    const steps = screen.getByRole("list", { name: "Étapes de v0.1.0" });
    expect(within(steps).getByText("chez Marie")).toBeDefined();
    expect(
      within(screen.getByRole("list", { name: "Où en est Marie" })).getByText(
        "4 groupes sur 6 validés",
      ),
    ).toBeDefined();
    await a11y(view.container);
    await user.click(screen.getByRole("button", { name: "Relancer Marie" }));
    expect(call).toHaveBeenCalledWith("versions.remind", { projectId: "p1", version: "0.1.0" });
    expect((await screen.findByRole("status")).textContent).toBe("Relance envoyée à Marie.");
  });

  it("says a second reminder on the same day is refused", async () => {
    const { user } = open(async () => pageOf("sent"), {
      "versions.remind": () => Promise.reject(new Error("versions.error.remindedToday")),
    });
    await heading("Chez Marie depuis le 7 févr.");
    await user.click(screen.getByRole("button", { name: "Relancer Marie" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Une relance est déjà partie aujourd’hui. Vous pourrez relancer demain.",
    );
  });

  it("does not offer to remind her to someone who may not", async () => {
    open(async () => pageOf("sent", false));
    await heading("Chez Marie depuis le 7 févr.");
    expect(screen.queryByRole("button", { name: "Relancer Marie" })).toBeNull();
  });

  it("says she has it without a date or a reminder when no submission was stored", async () => {
    open(async () => inState("sent", "with_client", false));
    await heading("Chez Marie");
    expect(screen.queryByRole("button", { name: "Relancer Marie" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Où en est Marie" })).toBeNull();
  });
});

const ASKED = "J’aimerais que le SMS commence par le prénom de la cliente.";

/** Marie asked for a change on the Rappels (open), and one on the Agenda that Awa answered. */
function withChanges(canAnswer = true): VersionPage {
  return {
    ...pageOf("sent"),
    changes: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        deliverable: "functional",
        part: "Rappels",
        item: null,
        text: ASKED,
        at: "2027-02-08T09:00:00Z",
        author: "Marie Lefèvre",
        answer: null,
        answerWith: canAnswer ? "functional.answerChange" : null,
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        deliverable: "functional",
        part: "Agenda du salon",
        item: "Bloquer des créneaux",
        text: "Une demi-journée.",
        at: "2027-02-08T10:00:00Z",
        author: "Marie Lefèvre",
        answer: { text: "C’est prévu.", at: "2027-02-08T12:00:00Z", by: "Awa Diallo" },
        answerWith: null,
      },
    ],
  } as VersionPage;
}

describe("her change requests (board FinVersionsChezMarie, KO-508)", () => {
  it("lists them under her progress, with Répondre on the open one, and sends the answer", async () => {
    const { call, user, changed, view } = open(async () => withChanges(), {
      "functional.answerChange": async () => ({}),
    });
    await heading("Chez Marie depuis le 7 févr.");
    const list = screen.getByRole("list", { name: "Les changements demandés par Marie" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      `forumChangement demandé sur Rappels : « ${ASKED} »Répondre`,
      "forumChangement demandé sur Agenda du salon (Bloquer des créneaux) : « Une demi-journée. » Awa a répondu le 8 févr.",
    ]);
    await a11y(view.container);
    await user.click(within(list).getByRole("button", { name: "Répondre" }));
    const dialog = await screen.findByRole("dialog", { name: "Répondre à Marie" });
    expect(within(dialog).getByText("Rappels")).toBeDefined();
    expect(within(dialog).getByText(`« ${ASKED} »`)).toBeDefined();
    const send = within(dialog).getByRole("button", { name: "Envoyer la réponse" });
    expect(send.hasAttribute("disabled")).toBe(true);
    await user.type(within(dialog).getByRole("textbox", { name: "Votre réponse" }), "Bonne idée.");
    await user.click(send);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(call).toHaveBeenCalledWith("functional.answerChange", {
      projectId: "p1",
      id: "11111111-1111-4111-8111-111111111111",
      text: "Bonne idée.",
    });
    expect((await screen.findByRole("status")).textContent).toBe("Réponse envoyée à Marie.");
    expect(changed).toHaveBeenCalled();
  });

  it("keeps the answer and says why when it fails", async () => {
    const { user } = open(async () => withChanges(), {
      "functional.answerChange": () => Promise.reject(new Error("down")),
    });
    await heading("Chez Marie depuis le 7 févr.");
    await user.click(screen.getByRole("button", { name: "Répondre" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "Bonne idée.");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer la réponse" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "La réponse n’est pas partie. Réessayez dans un instant.",
    );
    expect((within(dialog).getByRole("textbox") as HTMLTextAreaElement).value).toBe("Bonne idée.");
  });

  it("offers no Répondre to someone who may not answer", async () => {
    open(async () => withChanges(false));
    await heading("Chez Marie depuis le 7 févr.");
    expect(screen.getByRole("list", { name: "Les changements demandés par Marie" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Répondre" })).toBeNull();
  });
});

/** v0.1.0 signed by Marie on 9 February, v0.2.0 and v0.3.0 beside it (board FinVersionsSignee, KO-605). */
type Tag = NonNullable<VersionPage["signature"]>["tag"];
const PENDING: Tag = { name: "spec-v0.1.0", state: "pending", sha: null, reason: "sync" };

function signedPage(by: string | null = "Marie Lefèvre", next = true, tag = PENDING): VersionPage {
  const page = inState("sent", "validated", true);
  return {
    ...page,
    versions: next
      ? [
          { number: "0.1.0", state: "validated", current: false },
          { number: "0.2.0", state: "framing", current: true },
          { number: "0.3.0", state: "ideas", current: false },
        ]
      : [{ number: "0.1.0", state: "validated", current: true }],
    steps: ["framing", "validation", "construction", "acceptance", "delivery"].map((id, index) => ({
      id,
      state: (["done", "done", "current", "todo", "todo"] as const)[index],
    })),
    progress: [],
    signature: {
      at: "2027-02-09T10:00:00Z",
      by,
      fingerprint: "a".repeat(64),
      tag,
    },
  } as VersionPage;
}

describe("signed by Marie (board FinVersionsSignee, KO-605)", () => {
  it("says who signed and when, that the content no longer moves, and that the tag is pending", async () => {
    const { view } = open(async () => signedPage());
    await heading("Signée par Marie le 9 févr.");
    expect(screen.getByText("validée")).toBeDefined();
    expect(
      screen.getByText("Le contenu de v0.1.0 ne bouge plus. Tout changement passera dans v0.2.0."),
    ).toBeDefined();
    expect(screen.getByText("Version signée · repère en attente")).toBeDefined();
    const steps = screen.getByRole("list", { name: "Étapes de v0.1.0" });
    expect(within(steps).getByText("signée le 9 févr.")).toBeDefined();
    expect(within(steps).getByText("à découper en tickets")).toBeDefined();
    // Without the Tickets app (KO-901): no `Générer les tickets`.
    expect(screen.queryByRole("button", { name: "Générer les tickets" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Contenu de v0.1.0" })).toBeDefined();
    await a11y(view.container);
  });

  it("says a later version when none is open, and leaves the name out for a former member", async () => {
    open(async () => signedPage(null, false));
    await heading("Signée le 9 févr.");
    expect(
      screen.getByText(
        "Le contenu de v0.1.0 ne bouge plus. Tout changement passera dans une version suivante.",
      ),
    ).toBeDefined();
  });
});

describe("the Tickets app on the signed version (board FinVersionsSignee, KO-901)", () => {
  const overview =
    (brokenDown: boolean, canManage = true) =>
    async () => ({
      version: { number: "0.1.0", state: "validated" },
      brokenDown,
      canManage,
    });

  it("offers Générer les tickets while v0.1.0 has none, which opens the Tickets app on the breakdown", async () => {
    apps.add("tickets");
    const { call, user, view } = open(async () => signedPage(), {
      "tickets.overview": overview(false),
    });
    const button = await screen.findByRole("button", { name: "Générer les tickets" });
    expect(call).toHaveBeenCalledWith("tickets.overview", { projectId: "p1", versionId: "0.1.0" });
    await user.click(button);
    expect(shell.openApp).toHaveBeenCalledWith("tickets", "/breakdown");
    await a11y(view.container);
  });

  it("reads Ouvrir les tickets once they exist, and offers nothing to a Designer before", async () => {
    apps.add("tickets");
    const { user } = open(async () => signedPage(), { "tickets.overview": overview(true, false) });
    await user.click(await screen.findByRole("button", { name: "Ouvrir les tickets" }));
    expect(shell.openApp).toHaveBeenCalledWith("tickets", "/sprints");
    cleanup();
    open(async () => signedPage(), { "tickets.overview": overview(false, false) });
    await heading("Signée par Marie le 9 févr.");
    await waitFor(() =>
      expect(current.call).toHaveBeenCalledWith("tickets.overview", expect.anything()),
    );
    expect(screen.queryByRole("button", { name: "Générer les tickets" })).toBeNull();
  });

  it("offers nothing when the overview cannot be read", async () => {
    apps.add("tickets");
    open(async () => signedPage(), {
      "tickets.overview": () => Promise.reject(new Error("down")),
    });
    await heading("Signée par Marie le 9 févr.");
    await waitFor(() =>
      expect(current.call).toHaveBeenCalledWith("tickets.overview", expect.anything()),
    );
    expect(screen.queryByRole("button", { name: /tickets/ })).toBeNull();
  });
});

describe("the tag of the signed version (board FinVersionsSignee, KO-606)", () => {
  const SHA = "c0ffee0123456789c0ffee0123456789c0ffee01";

  it("says Koklo set spec-v0.1.0 on the repository once the tag is set", async () => {
    const { view } = open(async () =>
      signedPage("Marie Lefèvre", true, { ...PENDING, state: "set", sha: SHA, reason: null }),
    );
    await heading("Signée par Marie le 9 févr.");
    // The sentence beside its icon, the tag in a code box.
    const line = screen.getByText((_, element) =>
      element?.tagName === "SPAN"
        ? element.textContent ===
          "Version signée : Koklo a posé le repère spec-v0.1.0 sur le dépôt. Les tickets seront reliés à ce contenu."
        : false,
    );
    expect(within(line).getByText("spec-v0.1.0").tagName).toBe("CODE");
    expect(screen.queryByText("Version signée · repère en attente")).toBeNull();
    await a11y(view.container);
  });

  it("says when the tag failed after its retries, and when a tag set by hand holds its name", async () => {
    open(async () =>
      signedPage("Marie Lefèvre", true, { ...PENDING, state: "failed", reason: "unreachable" }),
    );
    await heading("Signée par Marie le 9 févr.");
    expect(screen.getByText(/Koklo n’a pas pu poser le repère/).textContent).toBe(
      "Version signée · Koklo n’a pas pu poser le repère spec-v0.1.0 sur le dépôt. Il réessaiera après le prochain enregistrement sur GitHub.",
    );
    cleanup();

    open(async () => ({
      ...signedPage("Marie Lefèvre", true, { ...PENDING, state: "failed", reason: "taken" }),
      handTag: { name: "spec-v0.1.0", sha: SHA },
    }));
    await heading("Signée par Marie le 9 févr.");
    expect(screen.getByText(/posé à la main existe déjà/).textContent).toBe(
      "Version signée · un repère spec-v0.1.0 posé à la main existe déjà sur le dépôt. Koklo ne le déplace pas.",
    );
    // Said once, in the tag line.
    expect(screen.queryByText(/Koklo ne l’importe pas/)).toBeNull();
  });

  it("reports a spec tag set by hand on a version not signed yet, and never imports it", async () => {
    open(async () => ({
      ...inState("sent", "with_client", true),
      handTag: { name: "spec-v0.1.0", sha: SHA },
    }));
    await heading("Chez Marie depuis le 7 févr.");
    expect(screen.getByText(/Koklo ne l’importe pas/).textContent).toBe(
      "Un repère spec-v0.1.0 posé à la main existe sur le dépôt (commit c0ffee0). Koklo ne l’importe pas.",
    );
  });
});
