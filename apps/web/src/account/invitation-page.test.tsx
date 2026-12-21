import { ORPCError } from "@orpc/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The page container of an invitation's link (KO-303): what the address may and may not do, the language step before
 * the acceptance, the answers that close the invitation, and the refusals of the public routes. The calls are replaced
 * by recorders; the texts are the French ones of the boards.
 */

const accept = vi.fn();
const decline = vi.fn();
const magicLink = vi.fn();
const social = vi.fn();
const signOut = vi.fn();
const navigate = vi.fn();
let search: { go?: string; error?: string } = {};
let me: {
  data?: unknown;
  error: unknown;
  isPending: boolean;
};

vi.mock("../lib/auth.ts", () => ({
  authClient: {
    signIn: {
      magicLink: (...args: unknown[]) => magicLink(...args),
      social: (...args: unknown[]) => social(...args),
      emailOtp: vi.fn(),
    },
    signOut: () => signOut(),
  },
  fetchServerConfig: async () => ({
    login: { github: true, magicLink: true },
    gitMode: "local",
    signup: "open",
  }),
}));
vi.mock("../lib/api.ts", () => ({
  browserTimeZone: () => "Europe/Paris",
  client: {},
  orpc: {
    team: {
      acceptInvitation: { mutationOptions: () => ({ mutationFn: accept }) },
      declineInvitation: { mutationOptions: () => ({ mutationFn: decline }) },
    },
  },
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useSearch: () => search,
}));
vi.mock("./gate.tsx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./gate.tsx")>()),
  useMe: () => me,
  ConfirmLanguage: () => <div data-testid="language-step" />,
}));

const { InvitationPage, pendingJoin } = await import("./invitation.tsx");

const ID = "11111111-1111-4111-8111-111111111111";
const LEA = {
  user: { id: "u1", name: "Léa Martin", email: "lea@atelier-lumiere.fr" },
  preferences: { locale: "fr", timeZone: "Europe/Paris" },
};
const OPEN = {
  state: "pending",
  email: LEA.user.email,
  role: "designer",
  organization: { name: "Atelier Lumière", logo: null, logoColor: null },
  inviter: "Awa Diallo",
  expiresAt: "2099-02-09T09:14:00Z",
};
const CANCELED = {
  state: "canceled",
  email: null,
  role: null,
  organization: null,
  inviter: null,
  expiresAt: null,
};

const answers: Response[] = [];
const fetched = vi.fn(async () => {
  const next = answers.shift();
  if (!next) throw new Error("no answer prepared");
  return next;
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const assign = vi.fn();

beforeEach(() => {
  search = {};
  me = { data: LEA, error: null, isPending: false };
  answers.length = 0;
  vi.stubGlobal("fetch", fetched);
  Object.defineProperty(window, "location", {
    value: { ...window.location, assign },
    writable: true,
  });
  window.localStorage.clear();
  // Signed out, the page speaks the browser's language.
  vi.spyOn(window.navigator, "language", "get").mockReturnValue("fr-FR");
  vi.spyOn(window.navigator, "languages", "get").mockReturnValue(["fr-FR", "fr"]);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <InvitationPage invitationId={ID} />
    </QueryClientProvider>,
  );
  return client;
}

const flush = () => act(async () => {});
const joinButton = () => screen.findByRole("button", { name: "Rejoindre Atelier Lumière" });

describe("the address of the link", () => {
  it("joins nobody on its own: ?go=1 without the click remembered shows the Join button", async () => {
    answers.push(json(OPEN));
    search = { go: "1" };
    await open();
    expect(await joinButton()).toBeTruthy();
    await flush();
    expect(accept).not.toHaveBeenCalled();
  });

  it("accepts when she comes back from her own click, and spends the mark", async () => {
    answers.push(json(OPEN));
    accept.mockResolvedValue({
      organizationId: "o1",
      organizationName: "Atelier Lumière",
      role: "designer",
      inviter: "Awa Diallo",
    });
    pendingJoin.mark(ID);
    search = { go: "1" };
    await open();
    expect(await screen.findByRole("heading", { name: "Bienvenue, Léa" })).toBeTruthy();
    expect(accept).toHaveBeenCalledOnce();
    expect(window.localStorage.getItem("koklo.invitation.pending")).toBeNull();
  });

  it("ignores a mark made for another invitation or gone stale", async () => {
    answers.push(json(OPEN));
    window.localStorage.setItem(
      "koklo.invitation.pending",
      JSON.stringify({ id: "22222222-2222-4222-8222-222222222222", until: Date.now() + 60_000 }),
    );
    search = { go: "1" };
    await open();
    await joinButton();
    expect(pendingJoin.matches(ID)).toBe(false);
    window.localStorage.setItem(
      "koklo.invitation.pending",
      JSON.stringify({ id: ID, until: Date.now() - 1 }),
    );
    expect(pendingJoin.matches(ID)).toBe(false);
    expect(accept).not.toHaveBeenCalled();
  });

  it("remembers her click when she asks for the link, before leaving for the mail", async () => {
    answers.push(json(OPEN));
    me = {
      error: new ORPCError("UNAUTHORIZED"),
      isPending: false,
    };
    magicLink.mockResolvedValue({ error: null });
    await open();
    fireEvent.click(await joinButton());
    await screen.findByRole("heading", { name: "Vérifiez votre boîte mail" });
    expect(pendingJoin.matches(ID)).toBe(true);
    expect(magicLink).toHaveBeenCalledOnce();
  });

  it("says GitHub must use the invited address, before leaving for it", async () => {
    answers.push(json(OPEN));
    me = { error: new ORPCError("UNAUTHORIZED"), isPending: false };
    await open();
    await joinButton();
    expect(
      await screen.findByText(/GitHub doit connaître l’adresse lea@atelier-lumiere.fr/),
    ).toBeTruthy();
  });
});

describe("joining", () => {
  it("asks for the language and time before accepting", async () => {
    answers.push(json(OPEN));
    me = {
      data: { ...LEA, preferences: { locale: null, timeZone: null } },
      error: null,
      isPending: false,
    };
    pendingJoin.mark(ID);
    search = { go: "1" };
    await open();
    expect(await screen.findByTestId("language-step")).toBeTruthy();
    expect(accept).not.toHaveBeenCalled();
  });

  it("shows how the invitation stands when it closed while she was here", async () => {
    answers.push(json(OPEN), json(CANCELED));
    accept.mockRejectedValue(
      new ORPCError("CONFLICT", { data: { key: "kit.error.invitationClosed", params: {} } }),
    );
    await open();
    fireEvent.click(await joinButton());
    expect(
      await screen.findByRole("heading", { name: "Cette invitation n’est plus valable" }),
    ).toBeTruthy();
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it("offers the link when her address was never confirmed", async () => {
    answers.push(json(OPEN));
    accept.mockRejectedValue(
      new ORPCError("FORBIDDEN", { data: { key: "kit.error.invitationUnverified", params: {} } }),
    );
    magicLink.mockResolvedValue({ error: null });
    await open();
    fireEvent.click(await joinButton());
    fireEvent.click(await screen.findByRole("button", { name: "M’envoyer le lien" }));
    await waitFor(() => expect(magicLink).toHaveBeenCalledOnce());
    expect((await screen.findByRole("status")).textContent).toContain(LEA.user.email);
  });
});

describe("declining and the wrong account", () => {
  it("asks before declining, and says when it failed", async () => {
    answers.push(json(OPEN));
    decline.mockRejectedValue(new Error("down"));
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Refuser l’invitation" }));
    expect(decline).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Garder l’invitation" }));
    expect(screen.getByRole("button", { name: "Refuser l’invitation" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Refuser l’invitation" }));
    fireEvent.click(screen.getByRole("button", { name: "Oui, refuser" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Impossible de refuser l’invitation pour le moment. Réessayez.",
    );
    expect(decline).toHaveBeenCalledOnce();
  });

  it("signs her out to switch account when she is signed in with another address", async () => {
    answers.push(json(OPEN));
    me = {
      data: { ...LEA, user: { ...LEA.user, email: "awa@atelier-lumiere.fr" } },
      error: null,
      isPending: false,
    };
    signOut.mockResolvedValue({ error: null });
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Changer de compte" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledOnce());
    await waitFor(() => expect(assign).toHaveBeenCalledWith(`/invitation/${ID}`));
  });
});

describe("when the page cannot be read", () => {
  it("says Koklo is not answering, in a title, and lets her try again", async () => {
    answers.push(json({}, 500), json(OPEN));
    await open();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Koklo ne répond pas" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await joinButton()).toBeTruthy();
  });

  it("tells the wait of a 429 in her language, with a button to try again", async () => {
    answers.push(
      json({ code: "RATE_LIMITED", key: "kit.error.rateLimited", params: { seconds: 30 } }, 429),
    );
    await open();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Trop de tentatives" }),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("30 secondes");
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeTruthy();
  });

  it("shows a status while the invitation is read", async () => {
    answers.push(json(OPEN));
    await open();
    expect(screen.getByRole("status").textContent).toContain("Ouverture de l’invitation");
    await joinButton();
  });

  it("tells the wait of a 429 on the request for a new link", async () => {
    answers.push(
      json({ ...OPEN, state: "expired", email: null }),
      json({ code: "RATE_LIMITED", key: "kit.error.rateLimited", params: { seconds: 1 } }, 429),
    );
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Demander un nouveau lien à Awa" }));
    expect((await screen.findByRole("alert")).textContent).toContain("1 seconde");
  });
});
