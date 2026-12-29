import {
  bindMessages,
  type ClientAttentionItem,
  createTranslator,
  defineApp,
  defineModule,
  kitMessages,
} from "@koklo/kit";
import { Shell, type ShellClientDesktop, type WindowsParams } from "@koklo/shell";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as webMessages from "../generated/paraglide/messages/_index.js";
import { LocaleProvider } from "../lib/i18n.tsx";
import { attentionSourcesOf, journeyOf, useWaitingItems } from "./client-desktop.tsx";
import { clientComingModules, clientDesktopModules, clientGroupStage } from "./client-modules.ts";
import { clientSettingsModule } from "./web-modules.ts";

/**
 * A client's desktop (KO-306): her apps are the shared views of the modules enabled in her space, with the apps still to
 * come after them; the page says where her project stands and shows nothing of the agency (no team dock, version or sprint).
 */

const calls = vi.hoisted(() => vi.fn());
vi.mock("../lib/api.ts", () => ({ callOperation: calls, orpc: {} }));

const load = () => Promise.resolve({ default: () => <p>{[].length}</p> });
const m = bindMessages(webMessages, "fr");
const translate = createTranslator([kitMessages, webMessages]).forLocale("fr");

const view = (title: string) => ({
  title,
  icon: "menu_book",
  routes: [{ path: "/", load }],
  sidebar: [],
});

/** The Idea as a workspace module: the agency's window and, beside it, the shared view. */
const idea = defineModule({
  id: "idea",
  name: "Idea",
  color: "#f59e0b",
  spaces: ["product", "client"],
  permissions: ["idea.read"],
  operations: [],
  apps: [
    defineApp({
      id: "idea",
      title: "web.apps.features.title",
      icon: "lightbulb",
      permission: "idea.read",
      routes: [{ path: "/", load }],
      sidebar: [],
      desktop: { page: "journey", order: 1 },
      client: { ...view("web.clientDesktop.label"), order: 1 },
    }),
  ],
});

/** A module of the agency's with no shared view: a client never sees it, even when it is enabled in her space. */
const team = defineModule({
  id: "team",
  name: "Team",
  color: "#d6409f",
  spaces: ["product"],
  permissions: ["team.read"],
  operations: [],
  apps: [
    defineApp({
      id: "team",
      title: "web.apps.settings.title",
      icon: "group",
      permission: "team.read",
      routes: [{ path: "/", load }],
      sidebar: [],
      desktop: { page: "organization" },
    }),
  ],
});

const names = (modules: ReturnType<typeof clientDesktopModules>) =>
  modules.flatMap((module) => (module.apps ?? []).map((app) => app.id));

describe("the apps of a client's desktop", () => {
  it("are the shared views of the modules enabled in her space, then the apps still to come", () => {
    expect(names(clientDesktopModules([idea, team], ["idea", "team"]))).toEqual([
      "idea",
      "client-progress",
      "client-trials",
      "client-site",
    ]);
  });

  it("leave out a module her space does not enable, and keep the apps to come", () => {
    expect(names(clientDesktopModules([idea, team], ["project-info"]))).toEqual([
      "client-progress",
      "client-trials",
      "client-site",
    ]);
  });

  it("give way to the module that lands with its own shared view of the same app", () => {
    const delivery = defineModule({
      id: "delivery",
      name: "Delivery",
      color: "#0d9488",
      spaces: ["product", "client"],
      permissions: ["delivery.read"],
      operations: [],
      apps: [
        defineApp({
          id: "client-site",
          title: "web.clientDesktop.site.title",
          icon: "language",
          permission: "delivery.read",
          routes: [{ path: "/", load }],
          sidebar: [],
          client: view("web.clientDesktop.site.title"),
        }),
      ],
    });
    const found = clientDesktopModules([delivery], ["delivery"]);
    expect(names(found)).toEqual(["client-site", "client-progress", "client-trials"]);
    expect(found[0]?.id).toBe("delivery");
  });

  it("wait for the stage of the project they belong to", () => {
    expect(clientComingModules.map((module) => module.apps?.[0]?.client?.stage)).toEqual([
      "construction",
      "acceptance",
      "delivery",
    ]);
  });
});

describe("a group that joins her window once a version was handed to her (KO-507)", () => {
  /** A module whose spec group joins "Votre projet" from the validation on, with its line on the desktop. */
  const spec = defineModule({
    id: "spec",
    name: "Spec",
    color: "#1e40af",
    spaces: ["product", "client"],
    permissions: ["spec.read", "spec.validate"],
    operations: [],
    apps: [
      defineApp({
        id: "spec",
        title: "web.apps.features.title",
        icon: "checklist",
        permission: "spec.read",
        routes: [{ path: "/", load }],
        sidebar: [],
        desktop: { page: "hidden" },
        clientGroup: {
          joins: "idea",
          label: "web.apps.features.title",
          stage: "validation",
          routes: [{ path: "/spec", load }],
          sidebar: [],
          attention: {
            operation: "spec.read",
            permission: "spec.validate",
            load: () => Promise.resolve({ default: () => [] }),
          },
        },
      }),
    ],
  });
  const routesOf = (stage: Parameters<typeof clientGroupStage>[0], handed: boolean) =>
    clientDesktopModules(
      [idea, spec],
      ["idea", "spec"],
      clientGroupStage(stage, handed),
    )[0]?.apps?.[0]?.routes.map((route) => route.path);
  const sourcesOf = (stage: Parameters<typeof clientGroupStage>[0], handed: boolean) =>
    attentionSourcesOf([idea, spec], ["idea", "spec"], clientGroupStage(stage, handed)).map(
      (source) => source.appId,
    );

  it("is not there while no version was handed to her", () => {
    expect(routesOf("framing", false)).toEqual(["/"]);
    expect(sourcesOf("framing", false)).toEqual([]);
  });

  it("stays when the version is back in framing with her changes, or once the next one is current", () => {
    for (const stage of ["framing", "validation", "construction"] as const) {
      expect(routesOf(stage, true)).toEqual(["/", "/spec"]);
      expect(sourcesOf(stage, true)).toEqual(["idea"]);
    }
  });

  it("goes by the project's own stage once it is later than the validation", () => {
    expect(clientGroupStage("framing", true)).toBe("validation");
    expect(clientGroupStage("idea", false)).toBe("idea");
    expect(clientGroupStage("acceptance", true)).toBe("acceptance");
    expect(clientGroupStage("construction", false)).toBe("construction");
  });
});

describe("the six steps", () => {
  it("name the stage she is at, with the person she writes the idea with", () => {
    const journey = journeyOf(m, "idea", { contact: "Awa Diallo", publishedOn: null });
    expect(journey.steps.map((step) => step.label)).toEqual([
      "Votre idée",
      "Préparation",
      "Votre validation",
      "Construction",
      "Vos essais",
      "Mise en ligne",
    ]);
    expect(journey.current).toBe(0);
    expect(journey.steps[0]?.meta).toBe("avec Awa");
  });

  it("say when the idea was published once it was", () => {
    const journey = journeyOf(m, "framing", { contact: "Awa Diallo", publishedOn: "2 févr." });
    expect(journey.current).toBe(1);
    expect(journey.steps[0]?.meta).toBe("publiée le 2 févr.");
  });
});

const desktop = (over: Partial<ShellClientDesktop> = {}): ShellClientDesktop => ({
  greeting: "Bonjour Marie",
  lead: "Awa et Koklo écrivent votre idée.",
  label: "Votre projet",
  contact: { name: "Awa Diallo", detail: "Votre contact · Atelier Lumière" },
  journey: journeyOf(m, "idea", { contact: "Awa Diallo", publishedOn: null }),
  waiting: {
    title: "Ce qui attend votre avis",
    items: [],
    emptyTitle: "Rien n’attend votre avis",
    emptyText: "Nous vous préviendrons.",
  },
  aside: { icon: "language", kicker: "Votre site", title: "Pas encore en ligne", text: "Bientôt." },
  ...over,
});

function Harness(props: {
  stage: Parameters<typeof journeyOf>[1];
  over: Partial<ShellClientDesktop>;
}) {
  const [windows, setWindows] = useState<WindowsParams>({});
  const stages = ["idea", "framing", "validation", "construction", "acceptance", "delivery"];
  const reached = new Set(
    stages.slice(0, stages.indexOf(props.stage) + 1).map((id) => `journey.${id}`),
  );
  return (
    <Shell
      locale="fr"
      modules={[...clientDesktopModules([idea, team], ["idea", "team"]), clientSettingsModule]}
      translate={translate}
      happened={(event) => reached.has(event)}
      windows={windows}
      onWindowsChange={setWindows}
      personId="marie"
      storage={null}
      settingsApp="settings"
      account={{
        name: "Marie Lefèvre",
        detail: "Client · Salon Lumière",
        kind: "client",
        doNotDisturb: false,
        onDoNotDisturbChange: vi.fn(),
        onSignOut: vi.fn(),
      }}
      clientDesktop={desktop(props.over)}
    />
  );
}

const renderDesktop = (stage: Parameters<typeof journeyOf>[1] = "idea", over = {}) =>
  render(
    <LocaleProvider locale="fr">
      <Harness stage={stage} over={over} />
    </LocaleProvider>,
  );

afterEach(cleanup);

describe("the desktop page", () => {
  it("is one page with no dots, and shows her project in her own words", () => {
    renderDesktop();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Bonjour Marie" })).toBeTruthy();
    expect(screen.getByText("Votre contact · Atelier Lumière")).toBeTruthy();
    const steps = screen.getByRole("list", { name: "Étapes de votre projet" });
    expect(within(steps).getAllByRole("listitem")).toHaveLength(6);
    const current = within(steps)
      .getAllByRole("listitem")
      .find((item) => item.getAttribute("aria-current") === "step");
    expect(current?.textContent).toContain("Votre idée");
    expect(current?.textContent).toContain("avec Awa");
  });

  it("holds her four apps in the dock, and no team dock, version or sprint", () => {
    renderDesktop();
    const dock = screen.getByRole("navigation", { name: "Dock" });
    expect(
      within(dock)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["Koklo", "Bureau", "Votre projet", "Avancement", "Vos essais", "Votre site"]);
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/v\d+\.\d+|sprint/i);
    expect(
      within(screen.getByRole("list", { name: "Apps" }))
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual([
      expect.stringContaining("Votre projet"),
      expect.stringContaining("Avancement"),
      expect.stringContaining("Vos essais"),
      expect.stringContaining("Votre site"),
    ]);
  });

  it("says what waits for her, or that nothing does", () => {
    const { unmount } = renderDesktop();
    expect(screen.getByText("Rien n’attend votre avis")).toBeTruthy();
    unmount();
    renderDesktop("idea", {
      waiting: {
        title: "Ce qui attend votre avis",
        items: [
          {
            id: "read",
            app: "idea",
            title: "Relire votre idée avec Awa",
            detail: "Votre projet › 1 page attend votre avis",
            action: "Relire",
          },
        ],
        emptyTitle: "",
        emptyText: "",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /Relire votre idée avec Awa/ }));
    expect(screen.getByRole("heading", { name: "Votre projet" })).toBeTruthy();
  });

  it("opens the apps of later stages on the coming-up screen, with no padlock", async () => {
    renderDesktop("framing");
    fireEvent.click(
      within(screen.getByRole("list", { name: "Apps" })).getByRole("button", {
        name: /Avancement/,
      }),
    );
    expect(
      await screen.findByText("Ici, vous suivez la construction de votre site, groupe par groupe."),
    ).toBeTruthy();
    expect(screen.getAllByText("Après votre validation").length).toBeGreaterThan(0);
    expect(document.querySelector(".ko-shell-coming-up")).toBeTruthy();
  });

  it("opens an app of a stage the project reached on its screen", async () => {
    renderDesktop("delivery");
    fireEvent.click(
      within(screen.getByRole("list", { name: "Apps" })).getByRole("button", {
        name: /Votre site/,
      }),
    );
    // The module that gives the app has not landed: its place says so, never an empty window.
    expect(await screen.findByText("Bientôt disponible")).toBeTruthy();
    expect(document.querySelector(".ko-shell-coming-up")).toBeNull();
  });
});

describe("what the apps say they wait for (KO-307)", () => {
  const attention = (items: ClientAttentionItem[]) => ({
    operation: "idea.comments",
    permission: "idea.comment",
    load: () => Promise.resolve({ default: () => items }),
  });
  const withAttention = (items: ClientAttentionItem[]) =>
    defineModule({
      id: "idea",
      name: "idea",
      color: "#f59e0b",
      spaces: ["product", "client"],
      permissions: ["idea.read", "idea.comment"],
      operations: [],
      apps: [
        defineApp({
          id: "idea",
          title: "Idée",
          icon: "menu_book",
          permission: "idea.read",
          routes: [{ path: "/", load }],
          sidebar: [],
          client: { ...view("Votre projet"), attention: attention(items) },
        }),
      ],
    });
  const line = { id: "idea-review", path: "/pour-qui", title: "Relire votre idée" };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
  );

  it("are asked only for the modules enabled in her space", () => {
    const module = withAttention([line]);
    expect(attentionSourcesOf([module], ["idea"]).map((source) => source.appId)).toEqual(["idea"]);
    expect(attentionSourcesOf([module], ["tickets"])).toEqual([]);
  });

  it("give their lines to the desktop under their app, read through the module's own operation", async () => {
    calls.mockResolvedValue({ comments: [] });
    const sources = attentionSourcesOf([withAttention([line])], ["idea"]);
    const { result } = renderHook(() => useWaitingItems("p1", sources, () => true, "fr"), {
      wrapper,
    });
    await waitFor(() => expect(result.current).toEqual([{ ...line, app: "idea" }]));
    expect(calls).toHaveBeenCalledWith("idea.comments", { projectId: "p1" });
  });

  it("are not asked at all for a person who lacks the verb (a Viewer), nor without a project", async () => {
    const sources = attentionSourcesOf([withAttention([line])], ["idea"]);
    const viewer = renderHook(() => useWaitingItems("p1", sources, () => false, "fr"), { wrapper });
    const none = renderHook(() => useWaitingItems(undefined, sources, () => true, "fr"), {
      wrapper,
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).not.toHaveBeenCalled();
    expect(viewer.result.current).toEqual([]);
    expect(none.result.current).toEqual([]);
  });

  it("say nothing, without retrying, when the read fails", async () => {
    calls.mockRejectedValue(new Error("down"));
    const sources = attentionSourcesOf([withAttention([line])], ["idea"]);
    const { result } = renderHook(() => useWaitingItems("p1", sources, () => true, "fr"), {
      wrapper,
    });
    await waitFor(() => expect(calls).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(calls).toHaveBeenCalledTimes(1);
    expect(result.current).toEqual([]);
  });
});
