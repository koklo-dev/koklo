import { defineApp, defineModule, manifestIssues } from "@koklo/kit";
import { desktopCatalog } from "@koklo/shell";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { demoOrganizationModules } from "../src/dev/shell-demo.ts";
import { ShellPage } from "../src/dev/shell-page.tsx";
import { LocaleProvider } from "../src/lib/i18n.tsx";
import { expiredWhen, githubDecision } from "../src/os/org/org-data-source.ts";
import {
  organizationApps,
  organizationAppsWith,
  organizationModule,
} from "../src/os/org/org-modules.ts";
import { organizationAccountModules } from "../src/os/web-modules.ts";

const open = (search: string) => {
  window.history.replaceState({}, "", `/dev/shell${search}`);
  return render(
    <LocaleProvider locale="fr">
      <ShellPage />
    </LocaleProvider>,
  );
};

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
});

describe("the organization's modules (KO-105)", () => {
  it("are valid and give the desktop its cards, its dock and its hidden new-project window", () => {
    const modules = [
      organizationModule("busy"),
      ...organizationApps,
      ...organizationAccountModules,
    ];
    expect(manifestIssues(modules)).toEqual([]);
    const catalog = desktopCatalog(modules);
    expect(catalog.dock.map((entry) => entry.key)).toEqual([
      "team",
      "agents",
      "activity",
      "settings",
    ]);
    // The new-project window opens from the "Nouveau projet" tile, never from the dock or a page.
    const placed = catalog.pages.flatMap((page) => page.apps.map((entry) => entry.key));
    expect(placed).not.toContain("new-project");
  });

  it("let a module that brings one of the dock's apps take its place, at its order (KO-913)", () => {
    const agents = defineModule({
      id: "agents",
      name: "Agents",
      operations: [],
      apps: [
        defineApp({
          id: "agents",
          title: "agents.app.title",
          icon: "smart_toy",
          permission: "team.members",
          routes: [{ path: "/", load: () => Promise.resolve({ default: () => null }) }],
          sidebar: [],
          desktop: { page: "hidden" },
        }),
      ],
    });
    const apps = organizationAppsWith([agents]);
    expect(apps.map((module) => module.id)).toEqual(["team", "agents", "activity"]);
    expect(apps[1]?.apps?.[0]).toMatchObject({
      title: "agents.app.title",
      permission: "team.members",
      desktop: { page: "organization", order: 2 },
    });
    expect(organizationAppsWith([])).toEqual(organizationApps);
  });

  it("swap the first card with the first project: Premiers pas, then À décider dans vos projets", () => {
    const widgetsOf = (state: "first" | "busy") =>
      (organizationModule(state).widgets ?? []).map((widget) => widget.id);
    expect(widgetsOf("first")).toEqual(["start", "team", "usage"]);
    expect(widgetsOf("busy")).toEqual(["decide", "team", "usage"]);
  });
});

describe("when the GitHub token expired", () => {
  const ZONE = "Africa/Lome";
  const now = new Date("2026-02-12T10:50:00Z");

  it("tells when, in the reader's day and time zone", () => {
    expect(expiredWhen("2026-02-12T09:02:00Z", "fr", ZONE, now).part).toBe("morning");
    expect(expiredWhen("2026-02-12T14:00:00Z", "fr", ZONE, now).part).toBe("afternoon");
    expect(expiredWhen("2026-02-12T19:30:00Z", "fr", ZONE, now).part).toBe("evening");
    expect(expiredWhen("2026-02-11T09:02:00Z", "fr", ZONE, now).part).toBe("yesterday");
    expect(expiredWhen("2026-02-03T09:02:00Z", "fr", ZONE, now)).toMatchObject({ part: "other" });
  });

  it("is a decision that opens GitHub in Settings", () => {
    const m = new Proxy({} as never, { get: (_, key) => () => String(key) });
    expect(githubDecision("2026-02-12T09:02:00Z", m, "fr", ZONE, now)).toMatchObject({
      id: "github-token",
      app: "settings",
      path: "/github",
    });
  });
});

describe("the organization's desktop on /dev/shell (boards FinOrg*)", () => {
  it("shows Premiers pas on the first day, with no project but the tile that makes one", async () => {
    open("?view=org&day=first");
    const start = await screen.findByRole("region", { name: "Premiers pas" });
    expect(await within(start).findByText("2 sur 5")).toBeTruthy();
    expect(
      await within(start).findByRole("button", { name: /Créer le premier projet/ }),
    ).toBeTruthy();
    expect(screen.queryByRole("region", { name: "À décider dans vos projets" })).toBeNull();
    const projects = screen.getByRole("navigation", { name: "Projets de l’organisation" });
    expect(within(projects).getAllByRole("button")).toHaveLength(1);
    expect(within(projects).getByText("Commencez ici")).toBeTruthy();
  });

  it("gives way to À décider dans vos projets once there are projects", async () => {
    open("?view=org");
    const decide = await screen.findByRole("region", { name: "À décider dans vos projets" });
    await waitFor(() => expect(within(decide).getAllByRole("button")).toHaveLength(3));
    expect(screen.queryByRole("region", { name: "Premiers pas" })).toBeNull();
    const projects = screen.getByRole("navigation", { name: "Projets de l’organisation" });
    expect(within(projects).getAllByRole("button")).toHaveLength(4);
    expect(within(projects).getByRole("button", { name: /Nouveau projet/ })).toBeTruthy();
    const team = screen.getByRole("region", { name: "Équipe" });
    expect(await within(team).findByText("4 personnes dans l’agence")).toBeTruthy();
    const usage = screen.getByRole("region", { name: "Koklo ce mois-ci" });
    expect(await within(usage).findByText("1,2 M")).toBeTruthy();
  });

  it("has the organization's dock: Team, Agents, Activity, then Settings", async () => {
    open("?view=org");
    const dock = await screen.findByRole("navigation", { name: "Dock" });
    const names = within(dock)
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label") ?? button.textContent);
    expect(names.slice(-4)).toEqual(["Équipe", "Agents", "Journal", "Réglages"]);
  });

  it("puts the expired GitHub token in the bell, with the way to renew it", async () => {
    open("?view=org");
    fireEvent.click(await screen.findByRole("button", { name: /^Notifications/ }));
    const panel = await screen.findByRole("dialog", { name: "Notifications" });
    await waitFor(() => expect(within(panel).getByText("Le jeton GitHub a expiré")).toBeTruthy());
    expect(within(panel).getByText(/Reconnectez GitHub dans Réglages/)).toBeTruthy();
  });

  it("says a card could not load, with a way to try again, instead of showing it empty", async () => {
    open("?view=org&fail=team,usage,decisions");
    const decide = await screen.findByRole("region", { name: "À décider dans vos projets" });
    expect(await within(decide).findByText(/n’a pas pu être chargé/)).toBeTruthy();
    // A failed query is not "nothing to decide".
    expect(within(decide).queryByText(/Rien à décider/)).toBeNull();
    const team = screen.getByRole("region", { name: "Équipe" });
    expect(within(team).getByText("L’équipe n’a pas pu être chargée.")).toBeTruthy();
    const usage = screen.getByRole("region", { name: "Koklo ce mois-ci" });
    expect(within(usage).getByText("L’usage du mois n’a pas pu être chargé.")).toBeTruthy();
    fireEvent.click(within(team).getByRole("button", { name: "Réessayer" }));
    expect(await within(team).findByText("4 personnes dans l’agence")).toBeTruthy();
    // The other cards keep their error until their own retry.
    expect(within(usage).getByRole("button", { name: "Réessayer" })).toBeTruthy();
    fireEvent.click(within(decide).getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(within(decide).getAllByRole("button")).toHaveLength(3));
  });

  it("keeps the demo modules valid", () => {
    expect(manifestIssues(demoOrganizationModules(true))).toEqual([]);
    expect(manifestIssues(demoOrganizationModules(false))).toEqual([]);
  });
});
