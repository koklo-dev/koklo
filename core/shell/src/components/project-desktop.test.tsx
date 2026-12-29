import { type AnyModule, defineApp, defineModule, type Translate } from "@koklo/kit";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WindowsParams } from "../state/window-state.ts";
import type { Crumb } from "../types.ts";
import { Shell, type ShellProps } from "./shell.tsx";

/** The project desktop's parts (KO-107): the breadcrumb, the line under each tile, the window's sidebar and the dock. */

const TEXTS: Record<string, string> = {
  "idea.title": "Idea",
  "tickets.title": "Tickets",
  "info.title": "Project info",
  "info.overview": "Overview",
  "info.people": "People",
  "info.group": "The project",
  "tickets.stage": "After the signature",
  "idea.need": "The idea first",
};
const translate: Translate = (key) => (typeof key === "string" ? (TEXTS[key] ?? key) : key.key);
const screenOf = (text: string) => () => Promise.resolve({ default: () => <p>{text}</p> });

function appModule(
  id: string,
  options: { page: "journey" | "hidden"; order?: number; after?: boolean; sidebar?: boolean },
): AnyModule {
  return defineModule({
    id,
    name: id,
    color: "#2563eb",
    spaces: ["product"],
    permissions: [`${id}.read`],
    operations: [],
    ...(options.after
      ? {
          availableWhen: {
            purpose: "idea.need",
            after: [
              {
                event: "versions.signed",
                need: "idea.need",
                stage: "tickets.stage",
                action: "idea.need",
              },
            ],
          },
        }
      : {}),
    apps: [
      defineApp({
        id,
        title: `${id === "idea" ? "idea" : id === "info" ? "info" : "tickets"}.title`,
        icon: "info",
        permission: `${id}.read`,
        routes: [
          { path: "/", load: screenOf(`${id} overview`) },
          { path: "/people", load: screenOf(`${id} people`) },
        ],
        sidebar: options.sidebar
          ? [
              {
                id: "overview",
                label: "info.overview",
                icon: "info",
                route: "/",
                group: "info.group",
              },
              {
                id: "people",
                label: "info.people",
                icon: "group",
                route: "/people",
                group: "info.group",
              },
            ]
          : [],
        desktop: { page: options.page, ...(options.order ? { order: options.order } : {}) },
      }),
    ],
  });
}

const modules = [
  appModule("idea", { page: "journey", order: 1 }),
  appModule("tickets", { page: "journey", order: 2, after: true }),
  appModule("info", { page: "hidden", sidebar: true }),
];

function renderShell(overrides: Partial<ShellProps> = {}) {
  let windows: WindowsParams = overrides.windows ?? {};
  const onWindowsChange = vi.fn((next: WindowsParams) => {
    windows = next;
  });
  const props = (): ShellProps => ({
    locale: "en",
    modules,
    translate,
    personId: "awa",
    storage: null,
    ...overrides,
    windows,
    onWindowsChange,
  });
  const view = render(<Shell {...props()} />);
  return { ...view, again: () => view.rerender(<Shell {...props()} />) };
}

afterEach(cleanup);

describe("the breadcrumb", () => {
  const project = (extra: Partial<Crumb>): readonly Crumb[] => [
    { id: "organization", label: "Atelier" },
    { id: "project", label: "Portail", ...extra },
  ];

  it("opens something when the project's name is clicked, and shows the badge after it", () => {
    const onSelect = vi.fn();
    renderShell({ breadcrumb: project({ onSelect, badge: "v0.1.0 · in framing", strong: true }) });
    const nav = screen.getByRole("navigation", { name: "Where you are" });
    expect(within(nav).getByText("v0.1.0 · in framing")).toBeTruthy();
    fireEvent.click(within(nav).getByRole("button", { name: "Portail" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("tints the badge amber while the version waits for the client (KO-506)", () => {
    renderShell({ breadcrumb: project({ badge: "v0.1.0 · to validate", badgeTone: "waiting" }) });
    const nav = screen.getByRole("navigation", { name: "Where you are" });
    const badge = within(nav).getByText("v0.1.0 · to validate").closest(".ko-shell-crumb-badge");
    expect(badge?.classList.contains("ko-shell-crumb-badge--waiting")).toBe(true);
  });

  it("keeps the name that opens and the arrow that switches apart, each with a name of its own", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const switched = vi.fn();
    renderShell({
      breadcrumb: project({
        onSelect,
        options: [
          { id: "a", label: "Portail", selected: true, onSelect: () => undefined },
          { id: "b", label: "Vitrine", onSelect: switched },
        ],
      }),
    });
    const nav = screen.getByRole("navigation", { name: "Where you are" });
    await user.click(within(nav).getByRole("button", { name: "Portail" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    await user.click(within(nav).getByRole("button", { name: "Portail, switch project" }));
    await user.click(await screen.findByRole("menuitem", { name: "Vitrine" }));
    expect(switched).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("ends the badge with the arrow that switches, as the boards draw it", async () => {
    const user = userEvent.setup();
    const switched = vi.fn();
    renderShell({
      breadcrumb: project({
        onSelect: vi.fn(),
        badge: "v0.1.0 · framing",
        options: [
          { id: "a", label: "Portail", selected: true, onSelect: () => undefined },
          { id: "b", label: "Vitrine", onSelect: switched },
        ],
      }),
    });
    const nav = screen.getByRole("navigation", { name: "Where you are" });
    // One badge, and it is the switch: no second arrow beside it.
    expect(nav.querySelectorAll(".ko-shell-crumb-badge")).toHaveLength(1);
    expect(nav.querySelector(".ko-shell-crumb--arrow")).toBeNull();
    const badge = within(nav).getByRole("button", {
      name: "v0.1.0 · framing, Portail, switch project",
    });
    expect(badge.textContent).toContain("v0.1.0 · framing");
    await user.click(badge);
    await user.click(await screen.findByRole("menuitem", { name: "Vitrine" }));
    expect(switched).toHaveBeenCalledTimes(1);
    // Escape closes the menu and returns focus to the arrow.
    await user.click(badge);
    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(badge);
  });

  it("lists the versions in the badge's menu, the followed one checked, then its actions (KO-603)", async () => {
    const user = userEvent.setup();
    const onFollow = vi.fn();
    const all = vi.fn();
    renderShell({
      breadcrumb: project({
        onSelect: vi.fn(),
        badge: "v0.1.0 · building",
        options: [{ id: "a", label: "Portail", selected: true, onSelect: () => undefined }],
        versions: {
          intro: "Several versions move at once. Pick the one the desktop follows.",
          label: "The project's versions",
          followed: "0.1.0",
          onFollow,
          items: [
            { id: "0.1.0", label: "v0.1.0", detail: "9 tickets", state: "building" },
            { id: "0.2.0", label: "v0.2.0", detail: "2 planned", state: "framing" },
          ],
          actions: [{ id: "all", label: "All versions", icon: "stacks", onSelect: all }],
        },
      }),
    });
    const nav = screen.getByRole("navigation", { name: "Where you are" });
    const badge = within(nav).getByRole("button", {
      name: "v0.1.0 · building, choose the version the desktop follows",
    });
    await user.click(badge);
    expect(
      await screen.findByText("Several versions move at once. Pick the one the desktop follows."),
    ).toBeTruthy();
    // The versions replace the projects: switching goes through the organization's desktop.
    expect(screen.queryByRole("menuitem", { name: "Portail" })).toBeNull();
    const radios = screen.getAllByRole("menuitemradio");
    expect(radios.map((radio) => radio.textContent)).toEqual([
      "checkv0.1.09 ticketsbuilding",
      "v0.2.02 plannedframing",
    ]);
    expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    await user.click(radios[1] as HTMLElement);
    expect(onFollow).toHaveBeenCalledWith("0.2.0");
    await user.click(badge);
    await user.click(await screen.findByRole("menuitem", { name: "All versions" }));
    expect(all).toHaveBeenCalledTimes(1);
  });

  it("says nothing above a single version", async () => {
    const user = userEvent.setup();
    renderShell({
      breadcrumb: project({
        onSelect: vi.fn(),
        badge: "v0.1.0 · framing",
        versions: {
          intro: "Several versions move at once.",
          label: "The project's versions",
          followed: "0.1.0",
          onFollow: vi.fn(),
          items: [{ id: "0.1.0", label: "v0.1.0", state: "framing" }],
        },
      }),
    });
    await user.click(
      screen.getByRole("button", {
        name: "v0.1.0 · framing, choose the version the desktop follows",
      }),
    );
    expect(await screen.findByRole("menuitemradio", { name: /v0.1.0/ })).toBeTruthy();
    expect(screen.queryByText("Several versions move at once.")).toBeNull();
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("shows no badge when the step has none (the client side)", () => {
    renderShell({ breadcrumb: project({}) });
    expect(document.querySelector(".ko-shell-crumb-badge")).toBeNull();
  });
});

describe("the line under each tile", () => {
  const journey = () => document.querySelector('[data-page="journey"]') as HTMLElement;

  it("shows the host's line, and the stage an app still waits for", () => {
    renderShell({
      appStatus: { idea: { line: "Published", current: true } },
      happened: () => false,
    });
    const lines = [...journey().querySelectorAll(".ko-shell-grid__status")].map(
      (line) => line.textContent,
    );
    expect(lines).toEqual(["Published", "After the signature"]);
  });

  it("shows none without a project: the host gives no status", () => {
    renderShell({ happened: () => false });
    expect(journey().querySelector(".ko-shell-grid__status")).toBeNull();
  });

  it("puts the project's stage apps first in search when the query names none", () => {
    renderShell({ appStatus: { tickets: { line: "Sprint 2", current: true } } });
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    fireEvent.change(screen.getByRole("combobox", { name: "Search" }), {
      target: { value: "zzz" },
    });
    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options[0]).toContain("Tickets");
    expect(options[0]).toContain("Sprint 2");
  });
});

describe("Project info's sidebar and the dock", () => {
  it("adds a subtitle under the app's name and a count on a section", () => {
    renderShell({
      windows: { w: "info", f: "info" },
      appInfo: { info: { subtitle: "The project at a glance", counts: { people: 4 } } },
    });
    const bar = screen.getByRole("navigation", { name: "In Project info" });
    expect(within(bar).getByText("The project at a glance")).toBeTruthy();
    const people = within(bar).getByRole("button", { name: /People/ });
    expect(people.textContent).toContain("4");
    expect(within(bar).getByRole("button", { name: /Overview/ }).textContent).not.toMatch(/\d/);
  });

  it("leaves out the sections the host hides, as for a client who may not read them", () => {
    renderShell({
      windows: { w: "info", f: "info" },
      appInfo: { info: { hidden: ["people"] } },
    });
    const bar = screen.getByRole("navigation", { name: "In Project info" });
    expect(within(bar).getByRole("button", { name: /Overview/ })).toBeTruthy();
    expect(within(bar).queryByRole("button", { name: /People/ })).toBeNull();
  });

  it("puts the host's group header over the sections, with a filled icon", () => {
    renderShell({
      windows: { w: "info", f: "info" },
      appInfo: { info: { group: "Your idea", groupIcon: "lightbulb" } },
    });
    const bar = screen.getByRole("navigation", { name: "In Project info" });
    expect(within(bar).getByText("Your idea")).toBeTruthy();
    expect(within(bar).queryByText("The project")).toBeNull();
    expect(bar.querySelector(".ko-shell-sidebar__group .ko-icon")?.textContent).toBe("lightbulb");
  });

  it("lists no dock tile for an app that has none while its window is up, and one when minimized", () => {
    const { again } = renderShell({ windows: { w: "info", f: "info" } });
    const dock = screen.getByRole("navigation", { name: "Dock" });
    expect(within(dock).queryByRole("button", { name: "Project info" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Minimize to the dock" }));
    again();
    expect(within(dock).getByRole("button", { name: "Project info" })).toBeTruthy();
  });

  it("gives focus back to the project's name when Project info, restored from the dock, is closed", () => {
    const { again } = renderShell({
      windows: { w: "info", f: "info" },
      breadcrumb: [{ id: "project", label: "Portail", onSelect: vi.fn(), strong: true }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Minimize to the dock" }));
    again();
    const dock = screen.getByRole("navigation", { name: "Dock" });
    fireEvent.click(within(dock).getByRole("button", { name: "Project info" }));
    again();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    again();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Portail" }));
  });
});
