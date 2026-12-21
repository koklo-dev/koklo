// @vitest-environment jsdom

import type { ModuleHost } from "@koklo/shell";
import { FormatProvider } from "@koklo/ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import IdeaScreen from "../src/ui/app/idea-screen.tsx";
import ClientIdeaScreen from "../src/ui/client/client-idea-screen.tsx";

let current: ModuleHost;
vi.mock("@koklo/shell", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@koklo/shell")>()),
  useModuleHost: () => current,
}));

afterEach(cleanup);

// jsdom lacks the layout APIs the dialog's primitives reach for.
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

const PUBLISHED = { version: 1, publishedAt: "2026-02-02T10:00:00.000Z" };
const page = (id: string, contentMd: string) => ({
  id,
  required: id === "besoin",
  status: "stable",
  contentMd,
  dismissed: false,
  version: 1,
});
const PAGES = [
  page("besoin", "Réserver en ligne.\n\nPayer un acompte."),
  page("pour-qui", "Les clientes du salon."),
  page("objectifs", "Moitié moins de rendez-vous manqués."),
];
const message = (over: Record<string, unknown>) => ({
  id: "c1",
  parentId: null,
  page: "pour-qui",
  body: "On a aussi des clients hommes.",
  side: "client",
  status: "open",
  createdAt: "2026-02-03T11:40:00.000Z",
  mine: true,
  author: "Marie Lefèvre",
  ...over,
});

interface Setup {
  comments?: unknown[];
  canComment?: boolean;
  canReply?: boolean;
  agency?: string;
  published?: typeof PUBLISHED | null;
  canWrite?: boolean;
  fail?: (operation: string) => Error | undefined;
  errorKey?: string;
}

function host(setup: Setup = {}) {
  const calls: [string, Record<string, unknown>][] = [];
  const call = vi.fn(async (operation: string, input: unknown) => {
    calls.push([operation, input as Record<string, unknown>]);
    const failure = setup.fail?.(operation);
    if (failure) throw failure;
    if (operation === "idea.get") {
      return {
        pages: setup.published === null ? [] : PAGES,
        canWrite: setup.canWrite === true,
        canPublish: false,
        published: setup.published === undefined ? PUBLISHED : setup.published,
      };
    }
    if (operation === "idea.comments") {
      return {
        comments: setup.comments ?? [],
        agency: setup.agency ?? "Atelier Lumière",
        canComment: setup.canComment ?? true,
        canReply: setup.canReply ?? false,
      };
    }
    return { id: "new", status: "open", createdAt: "2026-02-03T12:00:00.000Z" };
  });
  const value = {
    projectId: "p1",
    call: call as ModuleHost["call"],
    can: () => true,
    errorOf: () => (setup.errorKey ? { key: setup.errorKey, params: { seconds: 30 } } : undefined),
    proposalLabels: {},
    proposalErrorText: () => undefined,
  } as unknown as ModuleHost;
  return { value, calls };
}

const windowAt = (path: string) => ({
  appKey: "idea",
  path,
  params: {},
  navigate: () => undefined,
});

const inFrench = (ui: ReactElement) =>
  render(
    <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
      {ui}
    </FormatProvider>,
  );

const axeOf = (container: HTMLElement) =>
  axe.run(container, { rules: { "color-contrast": { enabled: false } } });

describe("the client's idea (KO-307, FinMarieIdee)", () => {
  it("shows the published page read-only, with the agency's words and no editing control", async () => {
    const { value } = host({ comments: [message({ status: "answered" })] });
    current = value;
    inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Pour qui" })).toBeTruthy();
    expect(screen.getByText("Les clientes du salon.")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText(/L’équipe d’Atelier Lumière a écrit votre idée/)).toBeTruthy();
    expect(screen.getByText("Publiée le 2 févr.")).toBeTruthy();
    // The team has answered: her turn.
    expect(screen.getByText("Attend votre avis")).toBeTruthy();
  });

  it("splits the need into paragraphs and shows only the page of the path", async () => {
    current = host().value;
    inFrench(<ClientIdeaScreen {...windowAt("/")} />);
    await screen.findByText("Réserver en ligne.");
    expect(screen.getByText("Payer un acompte.")).toBeTruthy();
    expect(screen.queryByText("Les clientes du salon.")).toBeNull();
  });

  it("says the idea is not published yet, and shows no draft", async () => {
    current = host({ published: null }).value;
    inFrench(<ClientIdeaScreen {...windowAt("/")} />);
    expect(await screen.findByText(/pas encore publiée/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Commenter" })).toBeNull();
  });

  it("says it is loading, then offers to try again when the idea cannot be read", async () => {
    let broken = true;
    const { value } = host({
      fail: (operation) => (broken && operation === "idea.get" ? new Error("down") : undefined),
    });
    current = value;
    inFrench(<ClientIdeaScreen {...windowAt("/")} />);
    expect(screen.getByRole("status").textContent).toContain("Chargement");
    const alert = await screen.findByRole("alert");
    broken = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByText("Réserver en ligne.")).toBeTruthy();
  });

  it("opens the comment form saying the team receives it, and sends it to the team as a whole", async () => {
    const { value, calls } = host();
    current = value;
    const user = userEvent.setup();
    inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    const opener = await screen.findByRole("button", { name: "Commenter" });
    await user.click(opener);
    const dialog = await screen.findByRole("dialog", { name: "Commenter « Pour qui »" });
    expect(
      within(dialog).getByText(/L’équipe d’Atelier Lumière reçoit votre demande/),
    ).toBeTruthy();
    // No recipient to pick: it is for the team.
    expect(within(dialog).queryByRole("combobox")).toBeNull();
    await user.type(
      within(dialog).getByRole("textbox", { name: "Qu’aimeriez-vous dire ?" }),
      "On a des clients hommes <b>aussi</b>",
    );
    await user.click(within(dialog).getByRole("button", { name: "Envoyer à l’équipe" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.find(([operation]) => operation === "idea.comment")).toEqual([
      "idea.comment",
      { projectId: "p1", page: "pour-qui", body: "On a des clients hommes <b>aussi</b>" },
    ]);
    expect(screen.getByRole("status").textContent).toContain("envoyé à l’équipe");
    expect(document.activeElement).toBe(opener);
  });

  it("uses de, not d’, before a name that starts with a consonant", async () => {
    current = host({ agency: "Studio Nord" }).value;
    const user = userEvent.setup();
    inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    await user.click(await screen.findByRole("button", { name: "Commenter" }));
    expect(await screen.findByText(/L’équipe de Studio Nord reçoit votre demande/)).toBeTruthy();
  });

  it("keeps the text and says what went wrong when sending fails or is throttled", async () => {
    const setup: Setup = {
      fail: (operation) => (operation === "idea.comment" ? new Error("x") : undefined),
    };
    current = host(setup).value;
    const user = userEvent.setup();
    inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    await user.click(await screen.findByRole("button", { name: "Commenter" }));
    const dialog = await screen.findByRole("dialog");
    const field = within(dialog).getByRole("textbox");
    await user.type(field, "Mon texte");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer à l’équipe" }));
    expect((await within(dialog).findByRole("alert")).textContent).toContain(
      "Votre texte est gardé",
    );
    expect((field as HTMLTextAreaElement).value).toBe("Mon texte");
    // Throttled: the server's own reason, with the wait.
    setup.errorKey = "idea.error.commentRate";
    await user.click(within(dialog).getByRole("button", { name: "Envoyer à l’équipe" }));
    await waitFor(() =>
      expect(within(dialog).getByRole("alert").textContent).toContain("Réessayez dans 30 secondes"),
    );
    // Closing and reopening starts from an empty form, without the old error.
    await user.click(within(dialog).getByRole("button", { name: "Annuler" }));
    await user.click(await screen.findByRole("button", { name: "Commenter" }));
    expect(within(await screen.findByRole("dialog")).queryByRole("alert")).toBeNull();
  });

  it("does not send an empty comment, and says why", async () => {
    const { value, calls } = host();
    current = value;
    const user = userEvent.setup();
    inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    await user.click(await screen.findByRole("button", { name: "Commenter" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "   ");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer à l’équipe" }));
    expect(within(dialog).getByRole("alert").textContent).toContain("Écrivez quelques mots");
    expect(calls.some(([operation]) => operation === "idea.comment")).toBe(false);
  });

  it("marks the button busy while it sends, without disabling it", async () => {
    let release: () => void = () => undefined;
    const { value } = host();
    const original = value.call;
    current = {
      ...value,
      call: ((operation: string, input: unknown) =>
        operation === "idea.comment"
          ? new Promise<unknown>((resolve) => {
              release = () => resolve({ id: "x", status: "open", createdAt: "" });
            })
          : original(operation, input)) as ModuleHost["call"],
    };
    const user = userEvent.setup();
    inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    await user.click(await screen.findByRole("button", { name: "Commenter" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "Bonjour");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer à l’équipe" }));
    const busy = within(dialog).getByRole("button", { name: "Envoi…" });
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    expect(busy.hasAttribute("disabled")).toBe(false);
    release();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows the answer signed by whoever wrote it, and offers to continue the thread", async () => {
    const answer = message({
      id: "c2",
      parentId: "c1",
      body: "Bien vu, on l’ajoute.",
      side: "team",
      status: "answered",
      mine: false,
      author: "Awa Diallo",
      createdAt: "2026-02-03T14:00:00.000Z",
    });
    const { value, calls } = host({ comments: [message({ status: "answered" }), answer] });
    current = value;
    const user = userEvent.setup();
    inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    const thread = await screen.findByRole("region", { name: "Commentaires" });
    expect(within(thread).getByText("Awa Diallo")).toBeTruthy();
    expect(within(thread).getByText("Marie Lefèvre")).toBeTruthy();
    expect(within(thread).getByText("Bien vu, on l’ajoute.")).toBeTruthy();
    await user.click(within(thread).getByRole("button", { name: "Répondre" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "Merci");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer à l’équipe" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.find(([operation]) => operation === "idea.comment")?.[1]).toMatchObject({
      inReplyTo: "c1",
      page: "pour-qui",
    });
  });

  it("says the team when the answer's author has no name (a former member)", async () => {
    const answer = message({
      id: "c2",
      parentId: "c1",
      side: "team",
      mine: false,
      author: null,
      body: "Noté.",
    });
    current = host({ comments: [message({ status: "answered" }), answer] }).value;
    inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    const thread = await screen.findByRole("region", { name: "Commentaires" });
    expect(within(thread).getByText("L’équipe")).toBeTruthy();
  });

  it("gives a Viewer the idea to read and no way to comment", async () => {
    current = host({ canComment: false }).value;
    inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    await screen.findByText("Les clientes du salon.");
    expect(screen.queryByRole("button", { name: "Commenter" })).toBeNull();
    expect(screen.getByText(/Vous pouvez lire l’idée/)).toBeTruthy();
  });

  it("shows a comment's markup as text, never as elements", async () => {
    const body = `<img src=x onerror="window.pwned=1"><script>window.pwned=2</script>**gras**`;
    current = host({ comments: [message({ body })] }).value;
    const { container } = inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    const thread = await screen.findByRole("region", { name: "Commentaires" });
    expect(thread.textContent).toContain(body);
    expect(container.querySelector("img, script, strong")).toBeNull();
    expect((window as unknown as { pwned?: number }).pwned).toBeUndefined();
  });

  it("has no accessibility violation, on the page and with the form open", async () => {
    current = host({ comments: [message({ status: "answered" })] }).value;
    const user = userEvent.setup();
    const { container } = inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    await user.click(await screen.findByRole("button", { name: "Commenter" }));
    await screen.findByRole("dialog");
    expect((await axeOf(container)).violations.map((violation) => violation.id)).toEqual([]);
    expect((await axeOf(document.body)).violations.map((violation) => violation.id)).toEqual([]);
  });
});

describe("the team sees the comment on the idea page (KO-307, FinIdeeCommentaire)", () => {
  const teamHost = (comments: unknown[]) =>
    host({ canWrite: true, canReply: true, canComment: false, comments });

  it("shows the comment under the page with the chip, and answers it signed by the person", async () => {
    const { value, calls } = teamHost([message({ mine: false })]);
    current = value;
    const user = userEvent.setup();
    inFrench(<IdeaScreen {...windowAt("/pour-qui")} />);
    const thread = await screen.findByRole("region", { name: "Commentaires" });
    expect(within(thread).getByText("On a aussi des clients hommes.")).toBeTruthy();
    expect(screen.getByText("Commentée par Marie Lefèvre")).toBeTruthy();
    const reply = within(thread).getByRole("button", { name: "Répondre à Marie Lefèvre" });
    await user.click(reply);
    expect(within(thread).getByText(/signée de votre nom/)).toBeTruthy();
    await user.type(within(thread).getByRole("textbox", { name: "Votre réponse" }), "Bien vu.");
    await user.click(within(thread).getByRole("button", { name: "Envoyer la réponse" }));
    await waitFor(() =>
      expect(calls.find(([operation]) => operation === "idea.replyComment")).toEqual([
        "idea.replyComment",
        { projectId: "p1", commentId: "c1", body: "Bien vu." },
      ]),
    );
    // The reply goes back to the button that opened the form.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(thread).getByRole("button", { name: "Répondre à Marie Lefèvre" }),
      ),
    );
  });

  it("shows no chip and no thread on a page nobody commented, nor on the pages the client cannot see", async () => {
    current = teamHost([message({ page: "pour-qui", mine: false })]).value;
    inFrench(<IdeaScreen {...windowAt("/objectifs")} />);
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("region", { name: "Commentaires" })).toBeNull();
    expect(screen.queryByText(/Commentée par/)).toBeNull();
  });

  it("drops the chip once the thread is answered, and says so", async () => {
    current = teamHost([message({ mine: false, status: "answered" })]).value;
    inFrench(<IdeaScreen {...windowAt("/pour-qui")} />);
    const thread = await screen.findByRole("region", { name: "Commentaires" });
    expect(screen.queryByText(/Commentée par/)).toBeNull();
    expect(within(thread).getByText("Réponse envoyée")).toBeTruthy();
  });

  it("names the client when she has no name, and offers to try again when the comments cannot be read", async () => {
    current = teamHost([message({ mine: false, author: null })]).value;
    inFrench(<IdeaScreen {...windowAt("/pour-qui")} />);
    expect(await screen.findByText("Commentée par un contact client")).toBeTruthy();
    cleanup();
    current = host({
      canWrite: true,
      fail: (operation) => (operation === "idea.comments" ? new Error("down") : undefined),
    }).value;
    inFrench(<IdeaScreen {...windowAt("/pour-qui")} />);
    expect(
      (await screen.findByText("Impossible de charger les commentaires.", { exact: false }))
        .textContent,
    ).toBeTruthy();
  });

  it("has no accessibility violation with a thread and the answer form open", async () => {
    current = teamHost([message({ mine: false })]).value;
    const user = userEvent.setup();
    const { container } = inFrench(<IdeaScreen {...windowAt("/pour-qui")} />);
    await user.click(await screen.findByRole("button", { name: "Répondre à Marie Lefèvre" }));
    expect((await axeOf(container)).violations.map((violation) => violation.id)).toEqual([]);
  });
});

describe("moving through the idea and keeping up with the team (KO-307)", () => {
  const teamHost = (comments: unknown[]) =>
    host({ canWrite: true, canReply: true, canComment: false, comments });

  it("puts the focus on the title of the page she moves to, and forgets what was sent on the other one", async () => {
    current = host().value;
    const user = userEvent.setup();
    const view = inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    await user.click(await screen.findByRole("button", { name: "Commenter" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "Un mot");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer à l’équipe" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("status").textContent).toContain("envoyé à l’équipe");
    view.rerender(
      <FormatProvider locale="fr-FR" timeZone="Europe/Paris">
        <ClientIdeaScreen {...windowAt("/objectifs")} />
      </FormatProvider>,
    );
    const title = await screen.findByRole("heading", { level: 1, name: "Ce qui doit changer" });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.queryByText(/envoyé à l’équipe/)).toBeNull();
  });

  it("puts the focus on the title after a follow-up, when its button is gone", async () => {
    // Her follow-up reopens the thread: the server then has no "Répondre" for it.
    const setup: Setup = {
      comments: [message({ status: "answered" })],
      fail: (operation) => {
        if (operation === "idea.comment") setup.comments = [message({ status: "open" })];
        return undefined;
      },
    };
    current = host(setup).value;
    const user = userEvent.setup();
    inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    await user.click(await screen.findByRole("button", { name: "Répondre" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "Merci, et aussi");
    await user.click(within(dialog).getByRole("button", { name: "Envoyer à l’équipe" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const title = screen.getByRole("heading", { level: 1 });
    await waitFor(() => expect(document.activeElement).toBe(title));
  });

  it("shows the team's answer without a reload, when she comes back to the tab", async () => {
    const answer = message({
      id: "a1",
      parentId: "c1",
      side: "team",
      mine: false,
      author: "Awa Diallo",
      status: "answered",
      body: "Voici ma réponse",
    });
    const setup: Setup = { comments: [message({})] };
    current = host(setup).value;
    inFrench(<ClientIdeaScreen {...windowAt("/pour-qui")} />);
    await screen
      .findByText("Attend la réponse de l’équipe", { exact: false })
      .catch(() => undefined);
    expect(screen.queryByText("Voici ma réponse")).toBeNull();
    setup.comments = [message({ status: "answered" }), answer];
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(await screen.findByText("Voici ma réponse")).toBeTruthy();
  });

  it("announces a sent answer in a live region that was mounted before the answer", async () => {
    current = teamHost([message({ mine: false })]).value;
    const user = userEvent.setup();
    inFrench(<IdeaScreen {...windowAt("/pour-qui")} />);
    await user.click(await screen.findByRole("button", { name: "Répondre à Marie Lefèvre" }));
    const live = screen
      .getAllByRole("status")
      .find((region) => region.textContent === "") as HTMLElement;
    expect(live).toBeTruthy();
    await user.type(screen.getByRole("textbox", { name: "Votre réponse" }), "Voilà");
    await user.click(screen.getByRole("button", { name: "Envoyer la réponse" }));
    await waitFor(() => expect(live.textContent).not.toBe(""));
    expect(screen.getAllByRole("status")).toContain(live);
  });
});
