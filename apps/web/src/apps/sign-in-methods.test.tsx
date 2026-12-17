import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";

/** The sign-in methods of Settings → My account (KO-101): unlinking GitHub, and the return from a failed link. */

const unlinkAccount = vi.fn();
const listAccounts = vi.fn();
const navigate = vi.fn();
let search: { error?: string; link?: string } = {};

vi.mock("../lib/auth.ts", () => ({
  authClient: {
    listAccounts: (...args: unknown[]) => listAccounts(...args),
    unlinkAccount: (...args: unknown[]) => unlinkAccount(...args),
    linkSocial: vi.fn(),
  },
  fetchServerConfig: async () => ({
    login: { github: true, magicLink: true },
    gitMode: "local",
    signup: "open",
  }),
}));
vi.mock("../lib/api.ts", () => ({ client: {}, orpc: {} }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useSearch: () => search,
}));

const { SignInMethods } = await import("./settings-app.tsx");

async function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <LocaleProvider locale="fr">
      <QueryClientProvider client={client}>
        <SignInMethods email="awa@example.com" />
      </QueryClientProvider>
    </LocaleProvider>,
  );
  await screen.findByText("GitHub");
}

beforeEach(() => {
  search = {};
  listAccounts.mockResolvedValue({ data: [{ id: "a1", providerId: "github" }], error: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("unlinking GitHub", () => {
  it("shows the message of a failure that is not the last way in, never [object Object]", async () => {
    unlinkAccount.mockResolvedValue({
      data: null,
      error: { status: 500, code: "INTERNAL", message: "Le serveur a perdu la tête" },
    });
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Délier GitHub" }));
    await act(async () => {});
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Le serveur a perdu la tête");
    expect(alert.textContent).not.toContain("object");
  });
});

describe("the return from GitHub", () => {
  it("says the link failed only after a link started here", async () => {
    search = { error: "access_denied", link: "github" };
    await open();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(navigate).toHaveBeenCalled();
  });

  it("ignores any other ?error=", async () => {
    search = { error: "INVALID_TOKEN" };
    await open();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });
});
