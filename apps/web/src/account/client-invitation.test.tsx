import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The page of a client's invitation (KO-305): the agency's screens, the code sent on a click and typed by her, the wrong,
 * expired and exhausted codes, the resend that waits, the language step before the acceptance, and the welcome. The calls
 * are replaced by recorders; the texts are the French ones of the boards.
 */

const accept = vi.fn();
const emailOtp = vi.fn();
const magicLink = vi.fn();
const social = vi.fn();
const signOut = vi.fn();
const navigate = vi.fn();
let me: { data?: unknown; error: unknown; isPending: boolean };

vi.mock("../lib/auth.ts", () => ({
  authClient: {
    signIn: {
      magicLink: (...args: unknown[]) => magicLink(...args),
      social: (...args: unknown[]) => social(...args),
      emailOtp: (...args: unknown[]) => emailOtp(...args),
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
      declineInvitation: { mutationOptions: () => ({ mutationFn: vi.fn() }) },
    },
  },
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useSearch: () => ({}),
}));
vi.mock("./gate.tsx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./gate.tsx")>()),
  useMe: () => me,
  ConfirmLanguage: ({ variant, context }: { variant: string; context: string }) => (
    <div data-testid="language-step" data-variant={variant}>
      {context}
    </div>
  ),
}));

const { InvitationPage } = await import("./invitation.tsx");

const ID = "22222222-2222-4222-8222-222222222222";
const EMAIL = "marie@salon-lumiere.fr";
const MARIE = {
  user: { id: "u2", name: "Marie Laurent", email: EMAIL },
  preferences: { locale: "fr", timeZone: "Europe/Paris" },
};
const UNCONFIRMED = {
  user: MARIE.user,
  preferences: { locale: null, timeZone: null },
};
const OPEN = {
  state: "pending",
  email: EMAIL,
  role: "client",
  organization: { name: "Atelier Lumière", logo: null, logoColor: null },
  inviter: "Awa Diallo",
  expiresAt: "2099-02-09T09:14:00Z",
  project: "Portail de réservation",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const rateLimited = (seconds: number) =>
  json({ code: "RATE_LIMITED", key: "kit.error.rateLimited", params: { seconds } }, 429);

/** The calls of the page by route: the invitation's read, and the code's ask (answers are queued per route). */
const read = vi.fn(async () => json(OPEN));
const ask = vi.fn(async () => json({ ok: true }));
const fetched = vi.fn(async (url: string, init?: RequestInit) => {
  if (url.endsWith("/code") && init?.method === "POST") return ask();
  return read();
});

beforeEach(() => {
  me = { data: undefined, error: { code: "UNAUTHORIZED" }, isPending: false };
  read.mockImplementation(async () => json(OPEN));
  ask.mockImplementation(async () => json({ ok: true }));
  vi.stubGlobal("fetch", fetched);
  vi.spyOn(window.navigator, "language", "get").mockReturnValue("fr-FR");
  vi.spyOn(window.navigator, "languages", "get").mockReturnValue(["fr-FR", "fr"]);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function signedOutMe() {
  const { ORPCError } = await import("@orpc/client");
  me = { data: undefined, error: new ORPCError("UNAUTHORIZED"), isPending: false };
}

function tree(client: QueryClient) {
  return (
    <QueryClientProvider client={client}>
      <InvitationPage invitationId={ID} />
    </QueryClientProvider>
  );
}

async function open() {
  await signedOutMe();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(tree(client));
  return { client, view };
}

const flush = () => act(async () => {});
const getCode = () => screen.findByRole("button", { name: "Recevoir mon code" });

/** Types the 6 digits the way a paste does. */
function typeCode(code: string) {
  fireEvent.change(screen.getByLabelText("Chiffre 1 sur 6"), { target: { value: code } });
}
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: /Continuer|Vérification/ }));

async function toCodePage() {
  const opened = await open();
  fireEvent.click(await getCode());
  await screen.findByText(/Entrez le code envoyé à/);
  return opened;
}

describe("the client's page", () => {
  it("is the agency's: her project and address, no GitHub, only the legal links in its footer; and opening the link sends nothing", async () => {
    await open();
    expect(await screen.findByRole("heading", { name: "Votre projet vous attend" })).toBeTruthy();
    expect(
      screen.getByText(/Atelier Lumière vous invite à suivre « Portail de réservation »/),
    ).toBeTruthy();
    expect(screen.getByText(EMAIL)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /GitHub/ })).toBeNull();
    // No technical link (source code, self-hosting), but the privacy and legal notices (KO-309).
    const footer = within(screen.getByRole("navigation"));
    expect(footer.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/privacy?lang=fr",
      "/legal?lang=fr",
    ]);
    expect(screen.queryByText("Refuser l’invitation")).toBeNull();
    await flush();
    expect(ask).not.toHaveBeenCalled();
    expect(magicLink).not.toHaveBeenCalled();
    expect(emailOtp).not.toHaveBeenCalled();
  });

  it("asks for the code on the click only, with no address in the request, then shows the 6 boxes", async () => {
    await open();
    fireEvent.click(await getCode());
    expect(await screen.findByText(/Entrez le code envoyé à/)).toBeTruthy();
    expect(ask).toHaveBeenCalledTimes(1);
    const [url, init] = fetched.mock.calls.at(-1) ?? [];
    expect(url).toBe(`/api/invitations/${ID}/code`);
    expect(init).toEqual({ method: "POST" });
    expect(screen.getAllByLabelText(/^Chiffre \d sur 6$/)).toHaveLength(6);
    expect(screen.queryByLabelText(/adresse/i)).toBeNull();
    expect(
      (await screen.findByRole("button", { name: /Renvoyer un code dans \d+ s/ })).getAttribute(
        "aria-disabled",
      ),
    ).toBe("true");
  });

  it("says when to wait if the code cannot be asked for now, and stays on the page", async () => {
    ask.mockImplementation(async () => rateLimited(42));
    await open();
    fireEvent.click(await getCode());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/42/);
    expect(screen.getByRole("button", { name: "Recevoir mon code" })).toBeTruthy();
  });

  it("says plainly when the code could not be sent", async () => {
    ask.mockImplementation(async () => json({}, 500));
    await open();
    fireEvent.click(await getCode());
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Impossible d’envoyer le code",
    );
  });
});

describe("the code page", () => {
  it("shows FinMarieCodeFaux for a wrong code, with the tries left, and keeps the digits for correcting", async () => {
    emailOtp.mockResolvedValue({ error: { code: "INVALID_OTP" } });
    await toCodePage();
    typeCode("482931");
    submit();
    const alert = await screen.findByText(
      "Ce code ne correspond pas. Vérifiez le dernier e-mail reçu, il reste 4 essais.",
    );
    expect(alert.getAttribute("role")).toBe("alert");
    expect(emailOtp).toHaveBeenCalledWith({ email: EMAIL, otp: "482931" });
    expect((screen.getByLabelText("Chiffre 6 sur 6") as HTMLInputElement).value).toBe("1");
    expect(screen.getByLabelText("Chiffre 1 sur 6").getAttribute("aria-invalid")).toBe("true");
  });

  it("asks for a new code after 5 wrong tries: the code is dead, the main button gives another one", async () => {
    emailOtp.mockResolvedValue({ error: { code: "INVALID_OTP" } });
    await toCodePage();
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      typeCode("111111");
      submit();
      await waitFor(() => expect(emailOtp).toHaveBeenCalledTimes(attempt));
      await flush();
    }
    expect(await screen.findByText(/Trop d’essais : ce code ne marche plus/)).toBeTruthy();
    // The minute since the last code has not passed: the new one is announced, not offered yet.
    const main = screen.getByRole("button", { name: /Nouveau code dans \d+ s/ });
    expect(main.getAttribute("aria-disabled")).toBe("true");
    expect((screen.getByLabelText("Chiffre 1 sur 6") as HTMLInputElement).readOnly).toBe(true);
    // A sixth try is never sent: the code is dead.
    fireEvent.click(main);
    await flush();
    expect(emailOtp).toHaveBeenCalledTimes(5);
  });

  it("offers a new code when the server says it expired, and gives it once the wait is over", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    emailOtp.mockResolvedValue({ error: { code: "OTP_EXPIRED" } });
    await toCodePage();
    typeCode("482913");
    submit();
    expect(await screen.findByText(/Ce code a expiré : il est valable 10 minutes/)).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(61_000);
    });
    const again = screen.getByRole("button", { name: "Recevoir un nouveau code" });
    expect(again.getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(again);
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    // A new code starts from empty boxes and no problem.
    expect(await screen.findByText(`Un nouveau code est parti à ${EMAIL}.`)).toBeTruthy();
    expect((screen.getByLabelText("Chiffre 1 sur 6") as HTMLInputElement).value).toBe("");
  });

  it("makes her wait a minute before sending a code again, then sends it", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    await toCodePage();
    const wait = screen.getByRole("button", { name: "Renvoyer un code dans 60 s" });
    fireEvent.click(wait);
    await flush();
    expect(ask).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer un code" }));
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    expect(
      (await screen.findByRole("button", { name: /Renvoyer un code dans \d+ s/ })).getAttribute(
        "aria-disabled",
      ),
    ).toBe("true");
  });

  it("takes the tries left from the server's answer, so a reloaded page does not start again from 5", async () => {
    emailOtp.mockResolvedValue({ error: { code: "INVALID_OTP", attemptsLeft: 2 } });
    await toCodePage();
    typeCode("482931");
    submit();
    expect(
      await screen.findByText(
        "Ce code ne correspond pas. Vérifiez le dernier e-mail reçu, il reste 2 essais.",
      ),
    ).toBeTruthy();
  });

  it("waits for the answer when she asks for a code again: the button is busy, and the old error is gone", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    emailOtp.mockResolvedValue({ error: { code: "OTP_EXPIRED" } });
    await toCodePage();
    typeCode("482913");
    submit();
    expect(await screen.findByText(/Ce code a expiré : il est valable 10 minutes/)).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(61_000);
    });
    let release: (response: Response) => void = () => undefined;
    ask.mockImplementationOnce(() => new Promise<Response>((resolve) => (release = resolve)));
    const resend = screen.getByRole("button", { name: "Renvoyer un code" });
    fireEvent.click(resend);
    await flush();
    const busy = screen.getAllByRole("button", { name: "Envoi du code…" });
    expect(busy.length).toBeGreaterThan(0);
    expect(busy.every((button) => button.getAttribute("aria-disabled") === "true")).toBe(true);
    // A second click while the request runs asks for nothing more.
    fireEvent.click(busy[0] as HTMLElement);
    await flush();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Ce code a expiré/)).toBeNull();
    await act(async () => {
      release(json({ ok: true }));
    });
    expect(await screen.findByText(`Un nouveau code est parti à ${EMAIL}.`)).toBeTruthy();
  });

  it("does not type for her: an incomplete code is refused before anything is sent", async () => {
    await toCodePage();
    fireEvent.change(screen.getByLabelText("Chiffre 1 sur 6"), { target: { value: "48" } });
    submit();
    expect(await screen.findByText("Tapez les 6 chiffres du code.")).toBeTruthy();
    expect(emailOtp).not.toHaveBeenCalled();
  });
});

describe("after the code", () => {
  it("asks her language and time zone first, accepts only once they are saved, then welcomes her", async () => {
    emailOtp.mockResolvedValue({ error: null });
    accept.mockResolvedValue({
      organizationId: "o1",
      organizationName: "Atelier Lumière",
      role: "client",
      inviter: "Awa Diallo",
    });
    const { client, view } = await toCodePage();
    typeCode("482913");
    submit();
    await waitFor(() => expect(emailOtp).toHaveBeenCalledTimes(1));
    // Signed in, language not confirmed yet: the step comes first, with her project and the agency above it.
    me = { data: UNCONFIRMED, error: null, isPending: false };
    view.rerender(tree(client));
    const step = await screen.findByTestId("language-step");
    expect(step.getAttribute("data-variant")).toBe("client");
    expect(step.textContent).toBe("Portail de réservation · Atelier Lumière");
    await flush();
    expect(accept).not.toHaveBeenCalled();
    // She confirmed it: the acceptance runs, once, for her invitation.
    me = { data: MARIE, error: null, isPending: false };
    view.rerender(tree(client));
    expect(await screen.findByRole("heading", { name: "Bienvenue, Marie" })).toBeTruthy();
    expect(accept).toHaveBeenCalledTimes(1);
    expect(accept.mock.calls[0]?.[0]).toEqual({ invitationId: ID });
    expect(screen.getByText("Portail de réservation, avec Atelier Lumière")).toBeTruthy();
    // FinMarieArrivee: how it will go, in three steps, with the person who invited her.
    expect(screen.getByText("Voici comment ça va se passer.")).toBeTruthy();
    expect(screen.getByText("Vous écrivez l’idée avec Awa")).toBeTruthy();
    expect(screen.getByText("Vous validez chaque étape")).toBeTruthy();
    expect(screen.getByText("Vous essayez, puis le site part en ligne")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir mon projet" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/", search: {} }));
  });

  it("says the invitation closed when it did while she typed, instead of joining", async () => {
    emailOtp.mockResolvedValue({ error: null });
    const { ORPCError } = await import("@orpc/client");
    accept.mockRejectedValue(
      new ORPCError("CONFLICT", { data: { key: "kit.error.invitationExpired" } }),
    );
    const { client, view } = await toCodePage();
    typeCode("482913");
    submit();
    await waitFor(() => expect(emailOtp).toHaveBeenCalledTimes(1));
    read.mockImplementation(async () => json({ ...OPEN, state: "expired", email: null }));
    me = { data: MARIE, error: null, isPending: false };
    view.rerender(tree(client));
    await waitFor(() => expect(accept).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("heading", { name: "Cette invitation a expiré" })).toBeTruthy();
  });
});

describe("a person already signed in", () => {
  it("with the invited address joins on the click only, never on its own", async () => {
    me = { data: MARIE, error: null, isPending: false };
    accept.mockResolvedValue({
      organizationId: "o1",
      organizationName: "Atelier Lumière",
      role: "client",
      inviter: null,
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(tree(client));
    const open = await screen.findByRole("button", { name: "Ouvrir mon projet" });
    expect(screen.getByText(`Vous êtes connecté·e avec ${EMAIL}.`)).toBeTruthy();
    await flush();
    expect(accept).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
    fireEvent.click(open);
    expect(await screen.findByRole("heading", { name: "Bienvenue, Marie" })).toBeTruthy();
    expect(accept).toHaveBeenCalledTimes(1);
    expect(ask).not.toHaveBeenCalled();
  });

  it("with another address is not offered the invitation: no code, no join", async () => {
    me = {
      data: {
        user: { id: "u9", name: "Awa Diallo", email: "awa@atelier.fr" },
        preferences: MARIE.preferences,
      },
      error: null,
      isPending: false,
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(tree(client));
    const title = await screen.findByRole("heading", {
      name: "Cette invitation est pour une autre adresse",
    });
    expect(
      within(title.closest("section") as HTMLElement).getByText(/marie@salon-lumiere.fr/),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Recevoir mon code" })).toBeNull();
    await flush();
    expect(accept).not.toHaveBeenCalled();
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("the team's invitation", () => {
  it("keeps its own page: GitHub offered, no code asked for", async () => {
    read.mockImplementation(async () => json({ ...OPEN, role: "designer", project: null }));
    await open();
    expect(await screen.findByRole("button", { name: /Rejoindre Atelier Lumière/ })).toBeTruthy();
    expect(await screen.findByRole("button", { name: /GitHub/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Recevoir mon code" })).toBeNull();
  });
});
