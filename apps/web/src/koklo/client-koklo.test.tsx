import { FormatProvider } from "@koklo/ui";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";

const callOperation = vi.fn();
vi.mock("../lib/api.ts", () => ({
  client: { koklo: { listConversations: vi.fn(), listMessages: vi.fn() } },
  callOperation,
  browserTimeZone: () => "UTC",
}));

const { Thread } = await import("./thread.tsx");
const { pageLabelOf } = await import("../os/client-desktop.tsx");
const { ClientKokloUnavailable } = await import("./client-card.tsx");

/**
 * Marie's small Koklo window (KO-308): her suggestions, the comment Koklo prepares as a card she decides on, and the
 * sentence when Koklo cannot answer. The thread is the team's, in her words.
 */

const PROJECT = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const labels: Record<string, string> = { "idea.sidebar.pourQui": "Pour qui" };
const openIdea = vi.fn();
const client = {
  contact: "Awa",
  pageLabel: pageLabelOf((key) => labels[key] ?? key, { "pour-qui": "idea.sidebar.pourQui" }),
  messageOperations: new Set(["idea.comment"]),
  openIdea,
};

/** The card as the server stored it: the comment Koklo asked for, waiting for her. */
const prepared = (status = "pending", input: Record<string, unknown> = {}) => ({
  id: "m2",
  role: "assistant" as const,
  parts: [
    {
      type: "tool-idea_comment",
      toolCallId: "c1",
      state: "output-available" as const,
      input: {},
      output: {
        status: "confirmation",
        summary: "Writes a comment to the team on a page of the published idea.",
        card: {
          type: "confirmation",
          confirmationId: CARD,
          operationId: "idea.comment",
          summary: "Writes a comment to the team on a page of the published idea.",
          input: {
            projectId: PROJECT,
            page: "pour-qui",
            body: "Pouvez-vous publier mon idée, ou me dire ce qu’il reste à faire avant ?",
            ...input,
          },
          status,
          expiresAt: "2099-01-01T00:00:00.000Z",
        },
      },
    },
    { type: "text" as const, text: "Votre message est prêt. Relisez-le." },
  ],
});

function draw(initialMessages: unknown[] = [], extra: Record<string, unknown> = {}) {
  return render(
    <LocaleProvider locale="fr">
      <FormatProvider locale="fr" timeZone="UTC">
        <Thread
          projectId={PROJECT}
          conversationId={initialMessages.length > 0 ? "conv" : undefined}
          initialMessages={initialMessages as never}
          context={() => ({ app: "idea", route: "/pour-qui", page: "Pour qui" })}
          expanded={false}
          hasPage
          focusRequest={0}
          onStarted={() => undefined}
          onFinished={() => undefined}
          client={client}
          {...extra}
        />
      </FormatProvider>
    </LocaleProvider>,
  );
}

/** A streamed answer in the UI message protocol, as the route sends it. */
function sse(text: string) {
  const events = [
    { type: "start" },
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: text },
    { type: "text-end", id: "t" },
    { type: "finish" },
  ];
  const body = `${events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")}data: [DONE]\n\n`;
  return new Response(body, {
    headers: { "content-type": "text/event-stream", "x-koklo-conversation": "conv" },
  });
}

const sent = (fetcher: ReturnType<typeof vi.fn>, at = 0) => {
  const init = (fetcher.mock.calls[at]?.[1] ?? {}) as RequestInit;
  return JSON.parse(String(init.body)) as { message: string };
};

beforeEach(() => {
  callOperation.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Marie's suggestions (KO-308)", () => {
  it("offer to read her idea with her contact and to write to the team, in her words", async () => {
    const fetcher = vi.fn(async () => sse("Voici votre idée."));
    vi.stubGlobal("fetch", fetcher);
    draw();
    expect(screen.queryByRole("button", { name: "Reformuler cette page" })).toBeNull();
    expect(screen.getByRole("button", { name: "Écrire à l’équipe" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Relire votre idée avec Awa" }));
    await screen.findByText("Voici votre idée.");
    expect(sent(fetcher).message).toBe("Je voudrais relire mon idée avec Awa.");
    // Once Koklo answered, only the way to the team stays.
    expect(screen.queryByRole("button", { name: "Relire votre idée avec Awa" })).toBeNull();
    expect(screen.getByRole("button", { name: "Écrire à l’équipe" })).toBeTruthy();
  });

  it("speak of the team when nobody shared the project with her", () => {
    draw([], { client: { ...client, contact: null } });
    expect(screen.getByRole("button", { name: "Relire votre idée avec l’équipe" })).toBeTruthy();
  });

  it("show no suggestion while a card waits for her", () => {
    draw([prepared()]);
    expect(screen.queryByRole("button", { name: "Écrire à l’équipe" })).toBeNull();
  });
});

describe("the comment Koklo prepared for her (KO-308)", () => {
  it("is a card in plain words: the page, her message, and nothing has gone", () => {
    draw([prepared()]);
    const card = screen.getByRole("article", { name: "Message préparé par Koklo" });
    expect(within(card).getByText("Préparé par Koklo · rien n’est parti")).toBeTruthy();
    expect(within(card).getByText("Pour qui")).toBeTruthy();
    // It goes to the team as a whole, never to a named person.
    expect(within(card).getByText("Votre message pour l’équipe")).toBeTruthy();
    expect(card.textContent).not.toContain("Awa");
    expect(within(card).getByText(/Pouvez-vous publier mon idée/)).toBeTruthy();
    // No operation, no technical words, no id.
    expect(card.textContent).not.toMatch(/idea\.comment|projectId|Writes a comment|irréversible/i);
    expect(callOperation).not.toHaveBeenCalled();
    for (const name of ["Envoyer à l’équipe", "Modifier", "Pas maintenant"]) {
      expect(within(card).getByRole("button", { name })).toBeTruthy();
    }
  });

  it("is sent with her own click only: the server sends it and says so, and no model turn follows", async () => {
    callOperation.mockResolvedValue({
      id: CARD,
      operationId: "idea.comment",
      outcome: "done",
      note: "Votre message est parti à l’équipe.",
    });
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    draw([prepared()]);
    fireEvent.click(screen.getByRole("button", { name: "Envoyer à l’équipe" }));
    await waitFor(() =>
      expect(callOperation).toHaveBeenCalledWith("agents.approveConfirmation", {
        confirmationId: CARD,
      }),
    );
    await screen.findByText("Envoyé à l’équipe");
    await screen.findByText("Votre message est parti à l’équipe.");
    // Nothing is said to a model: the thread did not call the chat route.
    expect(fetcher).not.toHaveBeenCalled();
    expect(callOperation).toHaveBeenCalledTimes(1);
  });

  it("says the message did not go when the server could not send it, apart from a sent one", async () => {
    callOperation.mockResolvedValue({
      id: CARD,
      operationId: "idea.comment",
      outcome: "failed",
      note: "Votre message n’est pas parti.",
    });
    draw([prepared()]);
    fireEvent.click(screen.getByRole("button", { name: "Envoyer à l’équipe" }));
    await screen.findByText("Pas envoyé : rien n’est parti");
    expect(screen.queryByText("Envoyé à l’équipe")).toBeNull();
    expect(screen.queryByText("Envoi en cours")).toBeNull();
    await screen.findByText("Votre message n’est pas parti.");
  });

  it("is never sent when she says not now: nothing is approved and the thread says nothing went", async () => {
    callOperation.mockResolvedValue({
      id: CARD,
      operationId: "idea.comment",
      outcome: "denied",
      note: "Rien n’est parti.",
    });
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    draw([prepared()]);
    fireEvent.click(screen.getByRole("button", { name: "Pas maintenant" }));
    await waitFor(() =>
      expect(callOperation).toHaveBeenCalledWith("agents.denyConfirmation", {
        confirmationId: CARD,
      }),
    );
    expect(callOperation).not.toHaveBeenCalledWith("agents.approveConfirmation", expect.anything());
    await screen.findByText("Rien n’est parti");
    await screen.findByText("Rien n’est parti.");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("closes the old request before she changes it: the composer takes her words only once it is closed", async () => {
    callOperation.mockResolvedValue({
      id: CARD,
      operationId: "idea.comment",
      outcome: "denied",
      note: "Rien n’est parti.",
    });
    draw([prepared()]);
    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    await waitFor(() =>
      expect(callOperation).toHaveBeenCalledWith("agents.denyConfirmation", {
        confirmationId: CARD,
      }),
    );
    await waitFor(() =>
      expect((screen.getByLabelText("Écrire à Koklo") as HTMLInputElement).value).toBe(
        "Reformule mon message : ",
      ),
    );
    expect(callOperation).not.toHaveBeenCalledWith("agents.approveConfirmation", expect.anything());
    // The old card has no button left to send it.
    expect(screen.queryByRole("button", { name: "Envoyer à l’équipe" })).toBeNull();
  });

  it("keeps the old request open and the composer empty when it could not be closed", async () => {
    callOperation.mockRejectedValue(new Error("offline"));
    draw([prepared()]);
    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect((screen.getByLabelText("Écrire à Koklo") as HTMLInputElement).value).toBe("");
  });

  it("shows the cleaned text with her line breaks and the thread it follows", () => {
    draw([
      prepared("pending", {
        body: "Bonjour,\nmerci !",
        inReplyTo: "33333333-3333-4333-8333-333333333333",
      }),
    ]);
    const card = screen.getByRole("article", { name: "Message préparé par Koklo" });
    expect(card.querySelector(".ko-chat-card__message")?.textContent).toBe("Bonjour,\nmerci !");
    expect(within(card).getByText("Suite de votre message précédent sur cette page")).toBeTruthy();
  });

  it("keeps her buttons and says so when the decision did not go", async () => {
    callOperation.mockRejectedValue(new Error("offline"));
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    draw([prepared()]);
    fireEvent.click(screen.getByRole("button", { name: "Envoyer à l’équipe" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Envoyer à l’équipe" })).toBeTruthy();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("shows a decision made before a reload, with no buttons", () => {
    draw([prepared("approved")]);
    expect(screen.getByText("Envoi en cours")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Envoyer à l’équipe" })).toBeNull();
    cleanup();
    draw([prepared("done")]);
    expect(screen.getByText("Envoyé à l’équipe")).toBeTruthy();
    cleanup();
    draw([prepared("failed")]);
    expect(screen.getByText("Pas envoyé : rien n’est parti")).toBeTruthy();
    expect(screen.queryByText("Envoi en cours")).toBeNull();
    cleanup();
    draw([prepared("expired")]);
    expect(screen.getByText("Expiré : rien n’est parti")).toBeTruthy();
  });

  it("does not trigger the same decision twice when she clicks fast", async () => {
    let release: () => void = () => undefined;
    callOperation.mockReturnValue(
      new Promise<unknown>((resolve) => {
        release = () =>
          resolve({ id: CARD, operationId: "idea.comment", outcome: "done", note: "Fait." });
      }),
    );
    draw([prepared()]);
    const send = screen.getByRole("button", { name: "Envoyer à l’équipe" });
    fireEvent.click(send);
    fireEvent.click(send);
    expect(send.getAttribute("aria-disabled")).toBe("true");
    release();
    await screen.findByText("Fait.");
    expect(callOperation).toHaveBeenCalledTimes(1);
  });
});

describe("the team's own card is unchanged (KO-308)", () => {
  it("keeps the generic confirmation for the agency's Koklo", () => {
    draw([prepared()], { client: undefined });
    expect(screen.getByText("Prêt à lancer, rien n’est parti")).toBeTruthy();
    expect(screen.queryByText("Préparé par Koklo · rien n’est parti")).toBeNull();
  });
});

describe("the page names and the unavailable sentence (KO-308)", () => {
  it("name the pages in her language, and an unknown page by its id", () => {
    expect(client.pageLabel("pour-qui")).toBe("Pour qui");
    expect(client.pageLabel("autre")).toBe("autre");
  });

  it("says Koklo cannot answer, with no word about keys, and opens her idea", () => {
    const open = vi.fn();
    render(
      <LocaleProvider locale="fr">
        <ClientKokloUnavailable onOpenIdea={open} />
      </LocaleProvider>,
    );
    const note = screen.getByRole("status");
    expect(note.textContent).toContain("Koklo ne peut pas répondre pour le moment.");
    expect(note.textContent).not.toMatch(/clé|IA|key/i);
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir votre idée" }));
    expect(open).toHaveBeenCalledTimes(1);
    // Only the sentence is a status; the button stays a plain button of the shared kit.
    expect(note.tagName).toBe("P");
    expect(note.querySelector("button")).toBeNull();
  });

  it("says the same sentence when the answer fails because the month's budget is spent", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ code: "TOO_MANY_REQUESTS", key: "kit.error.kokloClientRested" }),
            {
              status: 429,
            },
          ),
      ),
    );
    draw();
    fireEvent.click(screen.getByRole("button", { name: "Écrire à l’équipe" }));
    const note = await screen.findByText(/Koklo ne peut pas répondre pour le moment\./);
    expect(note.textContent).not.toMatch(/clé|budget|€|\$/i);
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir votre idée" }));
    expect(openIdea).toHaveBeenCalledTimes(1);
  });
});
