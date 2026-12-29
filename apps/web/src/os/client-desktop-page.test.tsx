import type { ClientDesktop as ClientDesktopData, Me, Project } from "@koklo/contract";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";

/**
 * The page of a client's desktop (KO-306), with the server's answers faked: which desktop is shown is the server's call,
 * the link she follows may name a project or an app that is not hers, and a failure offers a way out.
 */

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const FIRST = ID(1);
const SECOND = ID(2);
const STRANGER = ID(3);
const SPACE = ID(7);

const state = vi.hoisted(() => ({
  search: {} as { p?: string; w?: string; f?: string },
  desk: undefined as unknown,
  deskError: false,
  refetch: vi.fn(),
  navigate: vi.fn(),
  signOut: vi.fn(),
  switchOrganization: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => state.navigate,
  useSearch: () => state.search,
}));
vi.mock("../lib/api.ts", () => ({
  callOperation: vi.fn(),
  orpc: {
    desktop: {
      get: {
        queryOptions: () => ({
          queryKey: ["desktop"],
          queryFn: async () => {
            state.refetch();
            if (state.deskError) throw new Error("down");
            return state.desk;
          },
          retry: false,
        }),
      },
    },
    projects: {
      list: {
        queryOptions: () => ({
          queryKey: ["projects"],
          queryFn: async () => [project(FIRST, "Portail"), project(SECOND, "Boutique")],
          retry: false,
        }),
      },
    },
  },
}));
vi.mock("../lib/events.ts", () => ({ useProjectEvents: () => undefined }));
vi.mock("../lib/connection.ts", () => ({ useConnection: () => undefined }));
vi.mock("./idea-bar.ts", () => ({ useIdeaBar: () => undefined }));
vi.mock("./workspace-modules.ts", async () => {
  const { idea } = await import("./client-desktop-fixtures.tsx");
  return { useWorkspaceModules: () => ({ modules: [idea], catalogs: [] }) };
});
vi.mock("./top-bar-services.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./top-bar-services.ts")>()),
  useNotifications: () => ({
    items: [],
    unread: 0,
    arrive: () => undefined,
    onRead: () => undefined,
    onMarkAllRead: () => undefined,
  }),
  useModuleSearch: () => async () => [],
  useSwitchOrganization: () => state.switchOrganization,
}));
vi.mock("../lib/auth.ts", () => ({
  authClient: { signOut: () => state.signOut() },
  fetchServerConfig: vi.fn(),
}));

const { ClientDesktop } = await import("./client-desktop.tsx");

function project(id: string, name: string): Project {
  return {
    id,
    name,
    repoOwner: null,
    repoName: null,
    branch: null,
    description: null,
    contentLocale: "fr",
    color: "#5b3fd9",
    version: null,
    stage: null,
  };
}

const desk = (over: Partial<ClientDesktopData> = {}): ClientDesktopData => ({
  kind: "client",
  agency: "Atelier Lumière",
  spaces: [
    { id: SPACE, name: "Salon Lumière", modules: ["idea"] },
    { id: ID(8), name: "Autre Salon", modules: [] },
  ],
  projects: [
    {
      id: FIRST,
      spaceId: SPACE,
      stage: "idea",
      versionHanded: false,
      release: null,
      ideaPublishedAt: null,
      contact: { name: "Awa Diallo" },
    },
    {
      id: SECOND,
      spaceId: ID(8),
      stage: "idea",
      versionHanded: false,
      release: null,
      ideaPublishedAt: null,
      contact: null,
    },
  ],
  ...over,
});

const organization = (
  id: string,
  name: string,
  role: Me["organizations"][number]["role"],
  hasAiKey = false,
) => ({
  id,
  name,
  slug: id,
  logo: null,
  logoColor: null,
  role,
  projectCount: 1,
  joinedAt: "2026-01-01T00:00:00.000Z",
  lastOpenedAt: null,
  hasAiKey,
});

const meOf = (
  role: Me["organizations"][number]["role"] = "client",
  organizations = [organization("atelier", "Atelier Lumière", role)],
): Me => ({
  user: { id: "marie", name: "Marie Lefèvre", email: "marie@salon.fr", image: null },
  organizations,
  activeOrganizationId: "atelier",
  preferences: { locale: "fr", timeZone: null, timeZoneAutomatic: true, formatRegion: null },
});

function show(me: Me = meOf()) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider locale="fr">
        <ClientDesktop me={me} team={<p data-testid="team-desktop" />} />
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  state.search = {};
  state.desk = desk();
  state.deskError = false;
  state.refetch.mockClear();
  state.navigate.mockClear();
  state.signOut.mockReset().mockResolvedValue(undefined);
  state.switchOrganization.mockClear();
});
afterEach(cleanup);

describe("which desktop a person is given", () => {
  it("is the agency's when the server says she is not on the client side, whatever her organization's role", async () => {
    state.desk = desk({ kind: "team", agency: null, spaces: [], projects: [] });
    show(meOf("business"));
    expect(await screen.findByTestId("team-desktop")).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("is hers when the server says she is a client", async () => {
    show();
    expect(await screen.findByRole("heading", { level: 1, name: /Marie/ })).toBeTruthy();
    expect(screen.queryByTestId("team-desktop")).toBeNull();
  });
});

describe("the project she opens", () => {
  it("falls back to the first project shared with her when the link names one that is not hers", async () => {
    state.search = { p: STRANGER };
    show();
    expect(await screen.findByRole("heading", { level: 1, name: /Marie/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Portail/ })).toBeTruthy();
  });

  it("shows the apps of the space the project is shared with, not of her other spaces", async () => {
    show();
    await screen.findByRole("heading", { level: 1 });
    const apps = within(screen.getByRole("list", { name: "Apps" }));
    expect(apps.getByRole("button", { name: /Votre projet/ })).toBeTruthy();
  });

  it("opens no window for an agency app named in the link", async () => {
    state.search = { w: "project-info,team", f: "team" };
    show();
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector(".ko-shell-window")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Project info|Informations du projet/);
  });
});

describe("when her desktop does not open", () => {
  it("says so, and offers to try again or to sign out", async () => {
    state.deskError = true;
    show();
    expect(await screen.findByRole("alert")).toBeTruthy();
    state.deskError = false;
    const calls = state.refetch.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(state.refetch.mock.calls.length).toBeGreaterThan(calls));
    expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
  });

  it("signs her out from the error screen", async () => {
    state.deskError = true;
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Se déconnecter" }));
    await waitFor(() => expect(state.signOut).toHaveBeenCalled());
    vi.unstubAllGlobals();
  });
});

describe("her organizations and her role", () => {
  it("offers the pick to a Viewer who belongs to several, and names her role as it is", async () => {
    show(
      meOf("business", [
        organization("atelier", "Atelier Lumière", "business"),
        organization("nord", "Studio Nord", "client"),
      ]),
    );
    fireEvent.click(await screen.findByRole("button", { name: /Marie Lefèvre, actions rapides/ }));
    const panel = await screen.findByRole("dialog", { name: "Actions rapides" });
    expect(within(panel).getByText("Métier · Salon Lumière")).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: /Studio Nord/ }));
    expect(state.switchOrganization).toHaveBeenCalledWith("nord");
  });

  it("has no pick for a client with one organization", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: /Marie Lefèvre, actions rapides/ }));
    const panel = await screen.findByRole("dialog", { name: "Actions rapides" });
    expect(within(panel).queryByRole("group", { name: "Organisation" })).toBeNull();
    expect(within(panel).getByText("Client · Salon Lumière")).toBeTruthy();
  });
});

describe("her small Koklo window (KO-308)", () => {
  const withKey = (hasAiKey: boolean) =>
    meOf("client", [organization("atelier", "Atelier Lumière", "client", hasAiKey)]);

  it("opens on her words: read the idea with her contact, write to the team", async () => {
    show(withKey(true));
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Koklo" }));
    const panel = await screen.findByRole("complementary", { name: "Koklo" });
    expect(within(panel).getByRole("button", { name: "Relire votre idée avec Awa" })).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Écrire à l’équipe" })).toBeTruthy();
    // The agency's own suggestion and its coming-soon note are not hers.
    expect(within(panel).queryByRole("button", { name: "Reformuler cette page" })).toBeNull();
    expect(panel.textContent).not.toMatch(/arrive bientôt/);
  });

  it("says Koklo cannot answer, with no word about keys, when the agency has none, and opens her idea", async () => {
    show(withKey(false));
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Koklo" }));
    const panel = await screen.findByRole("complementary", { name: "Koklo" });
    expect(panel.textContent).toContain("Koklo ne peut pas répondre pour le moment.");
    expect(panel.textContent).not.toMatch(/clé d’IA|Réglages/);
    fireEvent.click(within(panel).getByRole("button", { name: "Ouvrir votre idée" }));
    expect(state.navigate).toHaveBeenCalled();
    const next = state.navigate.mock.calls.at(-1)?.[0] as { search: (prev: object) => object };
    expect(next.search({})).toMatchObject({ w: "idea", f: "idea" });
  });
});
