import type { Me } from "@koklo/contract";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../lib/i18n.tsx";
import { clientCanOf } from "../os/client-desktop.tsx";

/** What Settings holds for each side (KO-306): the agency's keys and repositories are not a client's. */

vi.mock("../lib/auth.ts", () => ({
  authClient: { listAccounts: async () => ({ data: [], error: null }), signOut: vi.fn() },
  fetchServerConfig: async () => ({
    login: { github: true, magicLink: true },
    gitMode: "local",
    signup: "open",
  }),
}));
vi.mock("../lib/api.ts", () => ({ client: {}, orpc: {}, callOperation: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useSearch: () => ({}),
}));

const { SettingsApp } = await import("./settings-app.tsx");

const meOf = (role: Me["organizations"][number]["role"]): Me => ({
  user: { id: "u", name: "Marie Lefèvre", email: "marie@salon.fr", image: null },
  organizations: [
    {
      id: "atelier",
      name: "Atelier",
      slug: "atelier",
      logo: null,
      logoColor: null,
      role,
      projectCount: 1,
      joinedAt: "2026-01-01T00:00:00.000Z",
      lastOpenedAt: null,
      hasAiKey: false,
    },
  ],
  activeOrganizationId: "atelier",
  preferences: { locale: "fr", timeZone: null, timeZoneAutomatic: true, formatRegion: null },
});

function sectionsOf(role: Me["organizations"][number]["role"], path = "/") {
  render(
    <LocaleProvider locale="fr">
      <QueryClientProvider client={new QueryClient()}>
        <SettingsApp me={meOf(role)} path={path} />
      </QueryClientProvider>
    </LocaleProvider>,
  );
  return within(screen.getByRole("navigation"))
    .getAllByRole("button")
    .map((button) => button.textContent);
}

afterEach(cleanup);

describe("the sections of Settings", () => {
  it("are the account and the look only, for a Client and for a Viewer", () => {
    expect(sectionsOf("client")).toHaveLength(2);
    cleanup();
    expect(sectionsOf("business")).toHaveLength(2);
    cleanup();
    expect(sectionsOf("business", "/github")).toHaveLength(2);
  });

  it("are all of them for the agency", () => {
    expect(sectionsOf("dev", "/account")).toHaveLength(5);
  });
});

describe("what her role holds on her desktop", () => {
  it("lets a Client read, comment and validate", () => {
    const can = clientCanOf("client");
    expect([
      can("idea.read"),
      can("idea.comment"),
      can("idea.validate"),
      can("idea.write"),
      can("tickets.clientRead"),
    ]).toEqual([true, true, true, false, true]);
  });

  it("lets a Viewer read and nothing else", () => {
    const can = clientCanOf("business");
    expect([
      can("idea.read"),
      can("idea.comment"),
      can("idea.validate"),
      can("tickets.clientRead"),
    ]).toEqual([true, false, false, true]);
  });
});
