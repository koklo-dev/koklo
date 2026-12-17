import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";

/**
 * The sign-in screens as a person uses them (KO-101): the link sent, "Renvoyer" after 60 s, the code typed on another
 * device, the expired link, and GitHub's states. Better Auth's client is replaced by a recorder; the texts are the
 * French ones of the boards.
 */

const magicLink = vi.fn();
const emailOtp = vi.fn();
const social = vi.fn();
const navigate = vi.fn();
let returnedError: string | undefined;

vi.mock("../lib/auth.ts", () => ({
  authClient: {
    signIn: {
      magicLink: (...args: unknown[]) => magicLink(...args),
      emailOtp: (...args: unknown[]) => emailOtp(...args),
      social: (...args: unknown[]) => social(...args),
    },
  },
  fetchServerConfig: async () => serverConfig,
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useSearch: () => ({ error: returnedError }),
}));

let serverConfig = {
  login: { github: true, magicLink: true },
  gitMode: "local",
  signup: "open",
};

const { SignIn, stateOfReturn } = await import("./sign-in.tsx");

function renderSignIn() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <LocaleProvider locale="fr">
      <QueryClientProvider client={client}>
        <SignIn />
      </QueryClientProvider>
    </LocaleProvider>,
  );
}

/** Renders and waits until the server's configuration has arrived and the form is there. */
async function open() {
  renderSignIn();
  await screen.findByRole("heading", { name: /Koklo|Vérifiez|expiré/ });
}

const flush = () => act(async () => {});
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function sendLinkTo(address: string) {
  await open();
  type("Votre adresse e-mail", address);
  fireEvent.click(screen.getByRole("button", { name: "Recevoir un lien de connexion" }));
  await screen.findByRole("heading", { name: "Vérifiez votre boîte mail" });
}

const digit = (position: number) =>
  screen.getByLabelText(`Chiffre ${position} sur 6`) as HTMLInputElement;
const typedCode = () => [1, 2, 3, 4, 5, 6].map((position) => digit(position).value).join("");
function typeCode(code: string) {
  fireEvent.paste(digit(1), { clipboardData: { getData: () => code } });
}

beforeEach(() => {
  returnedError = undefined;
  serverConfig = { login: { github: true, magicLink: true }, gitMode: "local", signup: "open" };
  magicLink.mockResolvedValue({ data: { status: true }, error: null });
  emailOtp.mockResolvedValue({ data: null, error: { code: "INVALID_OTP", status: 400 } });
  social.mockResolvedValue({ data: { url: "https://github.com/login", redirect: true } });
  window.localStorage.clear();
  window.sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("what a return from sign-in means", () => {
  it("maps Better Auth's error codes to the screen's states", () => {
    expect(stateOfReturn(undefined)).toEqual({ view: "form", github: "idle" });
    expect(stateOfReturn("INVALID_TOKEN")).toEqual({ view: "expired", github: "idle" });
    expect(stateOfReturn("access_denied")).toEqual({ view: "form", github: "cancelled" });
    expect(stateOfReturn("SIGNUP_CLOSED")).toEqual({ view: "form", github: "closed" });
    expect(stateOfReturn("account_not_linked")).toEqual({ view: "form", github: "unverified" });
    for (const code of ["email_does_not_match", "email_not_verified", "email_not_found"])
      expect(stateOfReturn(code)).toEqual({ view: "form", github: "unverified" });
    expect(stateOfReturn("unable_to_get_user_info")).toEqual({ view: "form", github: "error" });
    window.sessionStorage.setItem("koklo.signIn.githubRetried", "1");
    expect(stateOfReturn("unable_to_get_user_info")).toEqual({
      view: "form",
      github: "errorAgain",
    });
  });

  it("maps a code it does not know to a generic form error, never to GitHub", async () => {
    expect(stateOfReturn("something_new")).toEqual({ view: "form", github: "idle", unknown: true });
    returnedError = "something_new";
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval"], shouldAdvanceTime: true });
    await open();
    expect(screen.getByRole("alert").textContent).toBe("La connexion n’a pas abouti. Réessayez.");
    expect(screen.queryByText(/GitHub est/)).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(social).not.toHaveBeenCalled();
  });
});

describe("the address and the link", () => {
  it("asks for the link, then says where it went", async () => {
    await sendLinkTo("awa@atelier-lumiere.fr");
    expect(magicLink).toHaveBeenCalledWith({
      email: "awa@atelier-lumiere.fr",
      callbackURL: "/",
      errorCallbackURL: "/",
    });
    expect(screen.getByText("awa@atelier-lumiere.fr").tagName).toBe("B");
    expect(
      screen.getByText(
        (_, node) =>
          node?.tagName === "P" &&
          node.textContent ===
            "Un lien de connexion est parti à awa@atelier-lumiere.fr. Il est valable 15 minutes.",
      ),
    ).toBeTruthy();
    // The address is remembered by the browser, for the "expired" screen on the same device.
    expect(window.localStorage.getItem("koklo.signIn.email")).toBe("awa@atelier-lumiere.fr");
  });

  it("says when the link could not be sent, and what to do when there are too many tries", async () => {
    await open();
    magicLink.mockResolvedValueOnce({ data: null, error: { status: 500, message: "boom" } });
    type("Votre adresse e-mail", "awa@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Recevoir un lien de connexion" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Impossible d'envoyer le lien",
    );

    magicLink.mockResolvedValueOnce({
      data: null,
      error: { status: 429, key: "kit.error.rateLimited", params: { seconds: 840 } },
    });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir un lien de connexion" }));
    await flush();
    expect(screen.getByRole("alert").textContent).toContain("Trop de demandes");
    expect(screen.getByRole("alert").textContent).toContain("840 secondes");
  });

  it("offers a new link only after 60 s, then replaces the first one and clears the code", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await sendLinkTo("awa@example.com");
    typeCode("123");
    const resend = () => screen.getByRole("button", { name: /^Renvoyer/ });
    expect(resend().textContent).toBe("Renvoyer dans 60 s");

    fireEvent.click(resend());
    await flush();
    expect(magicLink).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(18_000);
    });
    expect(resend().textContent).toBe("Renvoyer dans 42 s");
    await act(async () => {
      vi.advanceTimersByTime(42_000);
    });
    expect(resend().textContent).toBe("Renvoyer");
    expect(resend().getAttribute("aria-disabled")).toBeNull();

    fireEvent.click(resend());
    await flush();
    expect(magicLink).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status").textContent).toBe(
      "Un nouveau lien est parti. L’ancien ne marche plus.",
    );
    expect(typedCode()).toBe("");
    expect(resend().textContent).toBe("Renvoyer dans 60 s");
  });

  it('says in the sent view when "Renvoyer" is refused', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await sendLinkTo("awa@example.com");
    await act(async () => {
      vi.advanceTimersByTime(18_000);
    });
    await act(async () => {
      vi.advanceTimersByTime(42_000);
    });
    magicLink.mockResolvedValueOnce({
      data: null,
      error: { status: 429, key: "kit.error.rateLimited", params: { seconds: 840 } },
    });
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer" }));
    await flush();
    const alert = screen.getByText(/Trop de demandes/);
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toContain("840 secondes");
    // Still on the sent view, and the next success clears the message.
    expect(screen.getByRole("heading", { name: /Vérifiez/ })).toBeTruthy();
  });

  it("goes back to the form with Changer d’adresse", async () => {
    await sendLinkTo("awa@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Changer d’adresse" }));
    expect(screen.getByRole("heading", { name: "Koklo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Recevoir un lien de connexion" })).toBeTruthy();
    await flush();
    expect(document.activeElement).toBe(screen.getByLabelText("Votre adresse e-mail"));
  });

  it("puts the keyboard in the first code box when the sent screen appears", async () => {
    await sendLinkTo("awa@example.com");
    expect(document.activeElement).toBe(digit(1));
    expect(screen.getByRole("group", { name: "Code à 6 chiffres" })).toBeTruthy();
  });
});

describe("the code typed on another device", () => {
  it("takes the whole code at once, with or without the space of the email, and signs in", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    emailOtp.mockResolvedValue({ data: { token: "t" }, error: null });
    await sendLinkTo("awa@example.com");

    typeCode("271 604");
    expect(typedCode()).toBe("271604");
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await flush();
    expect(emailOtp).toHaveBeenCalledWith({ email: "awa@example.com", otp: "271604" });
    expect(assign).toHaveBeenCalledWith("/");
    vi.unstubAllGlobals();
  });

  it("moves from box to box while typing and back with Backspace", async () => {
    await sendLinkTo("awa@example.com");
    for (const [index, value] of ["2", "7", "1"].entries())
      fireEvent.change(digit(index + 1), { target: { value } });
    expect(typedCode()).toBe("271");
    expect(document.activeElement).toBe(digit(4));
    fireEvent.keyDown(digit(4), { key: "Backspace" });
    expect(typedCode()).toBe("27");
    expect(document.activeElement).toBe(digit(3));
  });

  it("asks for the six digits before calling the server", async () => {
    await sendLinkTo("awa@example.com");
    typeCode("27");
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await flush();
    expect(emailOtp).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Tapez les 6 chiffres du code.");
  });

  it("counts the wrong codes: two tries left, one, then none", async () => {
    await sendLinkTo("awa@example.com");
    const submit = async () => {
      typeCode("482931");
      fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
      await flush();
    };
    await submit();
    expect(screen.getByRole("alert").textContent).toBe(
      "Ce code ne correspond pas. Vérifiez le dernier e-mail reçu, il reste 2 essais.",
    );
    expect(digit(1).getAttribute("aria-invalid")).toBe("true");
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("il reste 1 essai.");
    await submit();
    expect(screen.getByRole("alert").textContent).toBe(
      "Trop d’essais avec ce code. Demandez-en un nouveau avec « Renvoyer ».",
    );
  });

  it("says an expired code is expired, and a refused server answer is not blamed on the code", async () => {
    await sendLinkTo("awa@example.com");
    emailOtp.mockResolvedValueOnce({ data: null, error: { code: "OTP_EXPIRED", status: 400 } });
    typeCode("111111");
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await flush();
    expect(screen.getByRole("alert").textContent).toContain("Ce code a expiré.");

    emailOtp.mockResolvedValueOnce({
      data: null,
      error: { code: "TOO_MANY_ATTEMPTS", status: 403 },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await flush();
    expect(screen.getByRole("alert").textContent).toContain("Trop d’essais");

    emailOtp.mockResolvedValueOnce({ data: null, error: { status: 502 } });
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await flush();
    expect(screen.getByRole("alert").textContent).toContain("La connexion a échoué");
  });
});

describe("a link used twice, or too late", () => {
  it("shows Ce lien a expiré with the remembered address and sends a new link from it", async () => {
    window.localStorage.setItem("koklo.signIn.email", "awa@atelier-lumiere.fr");
    returnedError = "INVALID_TOKEN";
    await open();
    expect(screen.getByRole("heading", { name: "Ce lien a expiré" })).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Recevoir un nouveau lien" }),
    );
    expect(
      screen.getByText(
        (_, node) =>
          node?.tagName === "P" &&
          node.textContent ===
            "Un lien de connexion dure 15 minutes et ne sert qu’une fois. Recevez-en un nouveau à awa@atelier-lumiere.fr.",
      ),
    ).toBeTruthy();
    // The error is read once: the address no longer carries it.
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ to: "/", replace: true }));

    fireEvent.click(screen.getByRole("button", { name: "Recevoir un nouveau lien" }));
    await screen.findByRole("heading", { name: "Vérifiez votre boîte mail" });
    expect(magicLink).toHaveBeenCalledWith(
      expect.objectContaining({ email: "awa@atelier-lumiere.fr" }),
    );
  });

  it("asks for the address when this browser does not remember it (the link was asked elsewhere)", async () => {
    returnedError = "INVALID_TOKEN";
    await open();
    expect(screen.getByText(/Entrez votre adresse pour en recevoir un nouveau/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Recevoir un nouveau lien" }));
    expect(magicLink).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Votre adresse e-mail")).toBeTruthy();
  });

  it("lets her use another address", async () => {
    window.localStorage.setItem("koklo.signIn.email", "awa@example.com");
    returnedError = "INVALID_TOKEN";
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Utiliser une autre adresse" }));
    expect(screen.getByLabelText("Votre adresse e-mail")).toBeTruthy();
    await flush();
    expect(document.activeElement).toBe(screen.getByLabelText("Votre adresse e-mail"));
  });
});

describe("GitHub", () => {
  it("opens GitHub once, with a spinner and its explanation, and never twice", async () => {
    await open();
    const button = screen.getByRole("button", { name: "Continuer avec GitHub" });
    fireEvent.click(button);
    expect(social).toHaveBeenCalledWith({
      provider: "github",
      callbackURL: "/",
      errorCallbackURL: "/",
    });
    const busy = await screen.findByRole("button", { name: "Ouverture de GitHub…" });
    expect(busy.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("GitHub vous demande d’autoriser Koklo.")).toBeTruthy();
    fireEvent.click(busy);
    expect(social).toHaveBeenCalledTimes(1);
  });

  it("says it was cancelled, keeps everything else, and lets her start again", async () => {
    returnedError = "access_denied";
    await open();
    const note = screen.getByRole("status");
    // The icon's ligature is aria-hidden: only the words are read.
    expect(note.textContent?.replace(/^info/, "")).toBe(
      "Connexion annulée sur GitHub. Rien n’a été créé. Vous pouvez recommencer quand vous voulez.",
    );
    expect(screen.getByLabelText("Votre adresse e-mail")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuer avec GitHub" }));
    expect(social).toHaveBeenCalledTimes(1);
  });

  it("says GitHub is down, retries by itself once after 30 s, then stops", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    returnedError = "unable_to_get_user_info";
    await open();
    expect(screen.getByRole("alert").textContent?.replace(/^cloud_off/, "")).toBe(
      "GitHub ne répond pas. Koklo réessaie tout seul dans 30 secondes, ou réessayez maintenant.",
    );
    expect(screen.getByRole("button", { name: "Réessayer avec GitHub" })).toBeTruthy();

    social.mockResolvedValue({ data: null, error: { status: 502 } });
    await act(async () => {
      vi.advanceTimersByTime(29_000);
    });
    expect(social).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(1_500);
    });
    expect(social).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem("koklo.signIn.githubRetried")).toBe("1");
    // Failed again: the button stays for her to press, nothing goes round in circles.
    await act(async () => {
      vi.advanceTimersByTime(120_000);
    });
    expect(social).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Réessayer avec GitHub" })).toBeTruthy();
  });

  it("does not promise a retry when it already tried", async () => {
    window.sessionStorage.setItem("koklo.signIn.githubRetried", "1");
    returnedError = "unable_to_get_user_info";
    await open();
    expect(screen.getByRole("alert").textContent).not.toContain("tout seul");
  });

  it("says when an instance is by invitation and when GitHub has not confirmed the address", async () => {
    returnedError = "SIGNUP_CLOSED";
    serverConfig = { ...serverConfig, signup: "invite-only" };
    await open();
    expect(screen.getByRole("alert").textContent).toContain("Inscription sur invitation.");
    // The rule is said once: the note above is enough.
    expect(screen.queryByText(/Cette instance est sur invitation/)).toBeNull();
    cleanup();

    returnedError = undefined;
    await open();
    expect(screen.getAllByText(/sur invitation/)).toHaveLength(1);
    cleanup();

    returnedError = "account_not_linked";
    await open();
    expect(screen.getByRole("alert").textContent).toContain("Adresse non confirmée par GitHub.");
  });

  it("offers only what the server offers", async () => {
    serverConfig = { ...serverConfig, login: { github: false, magicLink: true } };
    await open();
    expect(screen.queryByRole("button", { name: "Continuer avec GitHub" })).toBeNull();
    expect(screen.getByRole("button", { name: "Recevoir un lien de connexion" })).toBeTruthy();
    cleanup();

    serverConfig = { ...serverConfig, login: { github: true, magicLink: false } };
    await open();
    expect(screen.queryByLabelText("Votre adresse e-mail")).toBeNull();
    expect(screen.getByRole("button", { name: "Continuer avec GitHub" })).toBeTruthy();
    cleanup();

    serverConfig = { ...serverConfig, login: { github: false, magicLink: false } };
    await open();
    expect(screen.getByRole("alert").textContent).toContain("Aucun moyen de connexion");
  });
});

describe("accessibility", () => {
  it("has no violation on the form, the sent screen and the expired screen", async () => {
    const check = async (container: HTMLElement) => {
      const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
      expect(
        result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" "))}`),
      ).toEqual([]);
    };
    await open();
    await check(document.body);
    cleanup();

    await sendLinkTo("awa@example.com");
    await check(document.body);
    // The group of six boxes is labelled by its question, each box by its position.
    const group = screen.getByRole("group", { name: "Code à 6 chiffres" });
    expect(within(group).getAllByRole("textbox")).toHaveLength(6);
    cleanup();

    returnedError = "INVALID_TOKEN";
    await open();
    await check(document.body);
  });
});
