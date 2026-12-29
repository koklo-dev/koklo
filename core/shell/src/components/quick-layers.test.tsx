import { type AnyModule, defineApp, defineModule, type Translate } from "@koklo/kit";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WindowsParams } from "../state/window-state.ts";
import type {
  AppWindowProps,
  ShellAccount,
  ShellNotification,
  ShellNotifications,
  ShellSearch,
} from "../types.ts";
import { BANNER_DURATION } from "./notifications.tsx";
import { SEARCH_DEBOUNCE } from "./search-palette.tsx";
import { Shell, type ShellProps } from "./shell.tsx";

const TEXTS: Record<string, string> = {
  "tickets.app.title": "Tickets",
  "settings.app.title": "Settings",
  "versions.app.title": "Versions",
};
const translate: Translate = (key) => (typeof key === "string" ? (TEXTS[key] ?? key) : key.key);

/** Every window shows the path it was opened at. */
const pathScreen = () =>
  Promise.resolve({ default: ({ appKey, path }: AppWindowProps) => <p>{`${appKey} ${path}`}</p> });

function appModule(id: string, color: string): AnyModule {
  return defineModule({
    id,
    name: id,
    color,
    spaces: ["product"],
    permissions: [`${id}.read`],
    operations: [],
    apps: [
      defineApp({
        id,
        title: `${id}.app.title`,
        icon: "tune",
        permission: `${id}.read`,
        routes: [
          { path: "/", load: pathScreen },
          { path: "/$section", load: pathScreen },
          { path: "/tickets/$id", load: pathScreen },
        ],
        sidebar: [],
        desktop: { page: "journey" },
      }),
    ],
  });
}

const modules = [
  appModule("tickets", "#2563eb"),
  appModule("versions", "#e8590c"),
  appModule("settings", "#5b6472"),
];

const note = (id: string, unread: boolean, title = `Title ${id}`): ShellNotification => ({
  id,
  app: "tickets",
  path: `/tickets/${id}`,
  title,
  detail: `Detail ${id}`,
  createdAt: new Date().toISOString(),
  unread,
});

function account(overrides: Partial<ShellAccount> = {}): ShellAccount {
  return {
    name: "Awa Diallo",
    detail: "Owner · Atelier Lumière",
    kind: "team",
    organizations: [
      { id: "atelier", name: "Atelier Lumière", detail: "4 people", current: true },
      { id: "nord", name: "Studio Nord", current: false },
    ],
    onOrganization: vi.fn(),
    doNotDisturb: false,
    onDoNotDisturbChange: vi.fn(),
    agents: { app: "settings", path: "/agents" },
    onSignOut: vi.fn(),
    ...overrides,
  };
}

function notifications(overrides: Partial<ShellNotifications> = {}): ShellNotifications {
  return {
    items: [note("TK-110", true), note("TK-112", false)],
    unread: 1,
    onRead: vi.fn(),
    onMarkAllRead: vi.fn(),
    ...overrides,
  };
}

function renderShell(overrides: Partial<ShellProps> = {}) {
  let windows: WindowsParams = {};
  const onWindowsChange = vi.fn((next: WindowsParams) => {
    windows = next;
  });
  const props = (): ShellProps => ({
    locale: "en",
    modules,
    translate,
    personId: "awa",
    storage: null,
    settingsApp: "settings",
    ...overrides,
    windows,
    onWindowsChange,
  });
  const view = render(<Shell {...props()} />);
  return {
    ...view,
    onWindowsChange,
    rerenderShell: (more: Partial<ShellProps> = {}) =>
      view.rerender(<Shell {...props()} {...more} />),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("acceptance criteria (KO-011)", () => {
  it("under Do not disturb, shows a moon on the avatar and no banner", () => {
    const arrived = note("TK-120", true, "TK-120 is ready to review");
    renderShell({
      account: account({ doNotDisturb: true }),
      notifications: notifications({ arrived }),
    });
    const avatar = screen.getByRole("button", {
      name: "Awa Diallo, quick actions, do not disturb on",
    });
    expect(avatar.querySelector(".ko-shell-avatar__moon")).toBeTruthy();
    expect(document.querySelector(".ko-shell-banner")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("");
    expect(screen.queryByText("TK-120 is ready to review")).toBeNull();
    const bell = screen.getByRole("button", { name: "Notifications, 1 unread" });
    expect(bell.textContent).toContain("notifications_paused");
  });

  it("gives a client neither Organization nor My agents in her quick actions", async () => {
    const user = userEvent.setup();
    renderShell({
      account: account({
        name: "Marie Lefèvre",
        detail: "Client · Salon Lumière",
        kind: "client",
        organizations: [{ id: "atelier", name: "Atelier Lumière", current: true }],
      }),
    });
    await user.click(screen.getByRole("button", { name: "Marie Lefèvre, quick actions" }));
    const panel = screen.getByRole("dialog", { name: "Quick actions" });
    expect(within(panel).queryByRole("group", { name: "Organization" })).toBeNull();
    expect(within(panel).queryByText("Atelier Lumière")).toBeNull();
    expect(within(panel).queryByRole("button", { name: "My agents" })).toBeNull();
    expect(within(panel).queryByRole("button", { name: /^Settings/ })).toBeNull();
    expect(within(panel).getByRole("button", { name: "My account" })).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Sign out" })).toBeTruthy();
  });
});

describe("a client who belongs to several organizations", () => {
  it("picks among them in her quick actions, and still has no My agents", async () => {
    const user = userEvent.setup();
    const onOrganization = vi.fn();
    renderShell({
      account: account({
        name: "Marie Lefèvre",
        detail: "Client · Salon Lumière",
        kind: "client",
        onOrganization,
      }),
    });
    await user.click(screen.getByRole("button", { name: "Marie Lefèvre, quick actions" }));
    const panel = screen.getByRole("dialog", { name: "Quick actions" });
    const organizations = within(panel).getByRole("group", { name: "Organization" });
    await user.click(within(organizations).getByRole("button", { name: /Studio Nord/ }));
    expect(onOrganization).toHaveBeenCalledWith("nord");
    expect(within(panel).queryByRole("button", { name: "My agents" })).toBeNull();
  });
});

describe("quick actions (KO-011)", () => {
  it("shows the four blocks to the team, and closes on Escape with focus back on the avatar", async () => {
    const user = userEvent.setup();
    const me = account();
    const onThemeChange = vi.fn();
    renderShell({ account: me, theme: "light", onThemeChange });
    const avatar = screen.getByRole("button", { name: "Awa Diallo, quick actions" });
    expect(avatar.querySelector(".ko-shell-avatar__moon")).toBeNull();
    expect(avatar.querySelector(".ko-shell-avatar")?.textContent).toBe("AD");
    await user.click(avatar);
    const panel = screen.getByRole("dialog", { name: "Quick actions" });
    expect(within(panel).getByText("Owner · Atelier Lumière")).toBeTruthy();
    const organizations = within(panel).getByRole("group", { name: "Organization" });
    expect(
      within(organizations)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["AAtelier Lumière4 peoplecheck", "SStudio Nord"]);
    expect(within(panel).getByRole("button", { name: "Settings" })).toBeTruthy();

    await user.click(within(panel).getByRole("switch", { name: "Do not disturb" }));
    expect(me.onDoNotDisturbChange).toHaveBeenCalledWith(true);
    await user.click(within(panel).getByRole("radio", { name: "Dark" }));
    expect(onThemeChange).toHaveBeenCalledWith("dark");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Quick actions" })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(avatar));
  });

  it("switches organization, opens Settings and My agents, and signs out", async () => {
    const user = userEvent.setup();
    const me = account();
    const { onWindowsChange, rerenderShell } = renderShell({ account: me });
    const open = () =>
      user.click(screen.getByRole("button", { name: "Awa Diallo, quick actions" }));
    await open();
    await user.click(screen.getByRole("button", { name: "Studio Nord" }));
    expect(me.onOrganization).toHaveBeenCalledWith("nord");
    expect(screen.queryByRole("dialog")).toBeNull();
    await open();
    const panel = () => screen.getByRole("dialog", { name: "Quick actions" });
    await user.click(within(panel()).getByRole("button", { name: "Settings" }));
    expect(onWindowsChange).toHaveBeenLastCalledWith({ w: "settings", f: "settings" });
    await open();
    await user.click(within(panel()).getByRole("button", { name: "My agents" }));
    rerenderShell();
    expect(await screen.findByText("settings /agents")).toBeTruthy();
    await open();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(me.onSignOut).toHaveBeenCalledOnce();
  });
});

describe("notifications (KO-011)", () => {
  it("lists them in the bell's panel, opens one in its app, and marks all as read", async () => {
    const user = userEvent.setup();
    const bell = notifications({ hasMore: true, onLoadOlder: vi.fn() });
    const { onWindowsChange, rerenderShell } = renderShell({ notifications: bell });
    const button = screen.getByRole("button", { name: "Notifications, 1 unread" });
    expect(button.querySelector(".ko-shell-bell__count")?.textContent).toBe("1");
    await user.click(button);
    const panel = screen.getByRole("dialog", { name: "Notifications" });
    const rows = within(panel).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByRole("img", { name: "Unread" })).toBeTruthy();
    expect(within(rows[1] as HTMLElement).queryByRole("img", { name: "Unread" })).toBeNull();
    await user.click(within(panel).getByRole("button", { name: "Older" }));
    expect(bell.onLoadOlder).toHaveBeenCalledOnce();
    await user.click(within(panel).getByRole("button", { name: "Mark all as read" }));
    expect(bell.onMarkAllRead).toHaveBeenCalledOnce();

    await user.click(within(panel).getByText("Title TK-112"));
    expect(bell.onRead).toHaveBeenCalledWith(bell.items[1]);
    expect(onWindowsChange).toHaveBeenLastCalledWith({ w: "tickets", f: "tickets" });
    rerenderShell();
    expect(await screen.findByText("tickets /tickets/TK-112")).toBeTruthy();
  });

  it("says when Do not disturb is on, and when there is nothing", async () => {
    const user = userEvent.setup();
    renderShell({
      account: account({ doNotDisturb: true }),
      notifications: notifications({ items: [], unread: 0 }),
    });
    await user.click(screen.getByRole("button", { name: "Notifications" }));
    const panel = screen.getByRole("dialog", { name: "Notifications" });
    expect(
      within(panel).getByText("Do not disturb is on. Alerts arrive here quietly."),
    ).toBeTruthy();
    expect(within(panel).getByText("Nothing new for now.")).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: "Mark all as read" })).toBeNull();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows a banner for a new one, which opens it or goes by itself", () => {
    vi.useFakeTimers();
    const arrived = note("TK-120", true, "TK-120 is ready to review");
    const bell = notifications({ arrived, onArrivedDone: vi.fn() });
    const { onWindowsChange } = renderShell({ account: account(), notifications: bell });
    // Said through the shell's live region, which was on the page before it came (KO-025).
    expect(screen.getByRole("status").textContent).toContain("TK-120 is ready to review");
    const banner = document.querySelector<HTMLElement>(".ko-shell-banner") as HTMLElement;
    expect(within(banner).getByText("TK-120 is ready to review")).toBeTruthy();
    fireEvent.click(within(banner).getByRole("button", { name: "Open" }));
    expect(bell.onRead).toHaveBeenCalledWith(arrived);
    expect(onWindowsChange).toHaveBeenLastCalledWith({ w: "tickets", f: "tickets" });
    act(() => vi.advanceTimersByTime(BANNER_DURATION));
    expect(bell.onArrivedDone).toHaveBeenCalledTimes(2);
    fireEvent.click(within(banner).getByRole("button", { name: "Close the notification" }));
    expect(bell.onArrivedDone).toHaveBeenCalledTimes(3);
  });

  it("goes after a few seconds even when the host renders again with new objects (KO-509)", () => {
    vi.useFakeTimers();
    const onArrivedDone = vi.fn();
    const arrived = note("TK-120", true, "TK-120 is ready to review");
    const { rerenderShell } = renderShell({
      account: account(),
      notifications: notifications({ arrived, onArrivedDone }),
    });
    // The host's bell refetches and its hook hands a new item and a new callback, more often than the banner lasts.
    for (let step = 0; step < 4; step += 1) {
      act(() => vi.advanceTimersByTime(BANNER_DURATION / 2));
      rerenderShell({
        notifications: notifications({
          arrived: { ...arrived },
          onArrivedDone: () => onArrivedDone(),
        }),
      });
    }
    expect(onArrivedDone).toHaveBeenCalledOnce();
  });

  it("names the banner's button after the notification, and draws what happened on the app's tile", () => {
    const arrived = { ...note("TK-120", true), icon: "warning", action: "Review" };
    renderShell({ account: account(), notifications: notifications({ arrived }) });
    const banner = document.querySelector<HTMLElement>(".ko-shell-banner") as HTMLElement;
    expect(within(banner).getByRole("button", { name: "Review" })).toBeTruthy();
    expect(banner.querySelector(".ko-icon")?.textContent).toBe("warning");
    expect(banner.className).not.toContain("is-over-window");
  });
});

describe("search ⌘K (KO-011)", () => {
  it("opens with ⌘K, groups apps, module results and Ask Koklo, and opens with Enter", async () => {
    const user = userEvent.setup();
    const search: ShellSearch = vi.fn(async (query: string) => [
      {
        module: "tickets",
        items: [
          {
            id: "TK-110",
            title: `TK-110 · ${query}`,
            detail: "Sprint 2",
            app: "tickets",
            path: "/tickets/TK-110",
          },
        ],
      },
      { module: "removed", items: [{ id: "x", title: "Gone", app: "removed" }] },
    ]);
    const { onWindowsChange, rerenderShell } = renderShell({
      search,
      searchScope: "Portail de réservation",
    });
    const opener = screen.getByRole("button", { name: "Search (⌘K)" });
    act(() => opener.focus());
    await user.keyboard("{Meta>}k{/Meta}");
    const dialog = screen.getByRole("dialog", { name: "Search" });
    const input = within(dialog).getByRole("combobox", { name: "Search" });
    expect(input.getAttribute("placeholder")).toBe("Search in Portail de réservation");
    const names = within(dialog)
      .getAllByRole("option")
      .map((option) => option.querySelector(".ko-shell-search__title")?.textContent);
    expect(names).toEqual(["Tickets", "Versions", "Settings"]);

    await user.type(input, "tick");
    await waitFor(() => expect(search).toHaveBeenCalledWith("tick", expect.any(AbortSignal)));
    const groups = await within(dialog).findAllByRole("group");
    expect(groups.map((group) => group.firstChild?.textContent)).toEqual([
      "Apps",
      "In the project",
      "Koklo",
    ]);
    expect(
      within(dialog)
        .getByRole("option", { name: /TK-110 · tick/ })
        .querySelector(".ko-shell-search__detail")?.textContent,
    ).toBe("Sprint 2");
    expect(within(dialog).getByRole("option", { name: /Ask Koklo: “tick”/ })).toBeTruthy();
    await user.keyboard("{ArrowDown}");
    const active = within(dialog).getByRole("option", { selected: true });
    expect(input.getAttribute("aria-activedescendant")).toBe(active.id);
    expect(active.textContent).toContain("TK-110 · tick");
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onWindowsChange).toHaveBeenLastCalledWith({ w: "tickets", f: "tickets" });
    rerenderShell();
    expect(await screen.findByText("tickets /tickets/TK-110")).toBeTruthy();
  });

  it("suggests the project's current apps with their stage line when the query names none", async () => {
    const user = userEvent.setup();
    const search: ShellSearch = async () => [
      {
        module: "tickets",
        items: [
          { id: "TK-1", title: "TK-1 · Cancel", detail: "Tickets › Sprint 2", app: "tickets" },
        ],
      },
      {
        module: "versions",
        items: [{ id: "F-3", title: "F-3 · Cancel", color: "#2563eb", app: "versions" }],
      },
    ];
    renderShell({
      search,
      appStatus: {
        tickets: { line: "Sprint 2 · 9 of 14 done", current: true },
        versions: { line: "v0.1.0 being built" },
      },
    });
    await user.click(screen.getByRole("button", { name: "Search (⌘K)" }));
    const dialog = screen.getByRole("dialog", { name: "Search" });
    const versions = within(dialog).getByRole("option", { name: /Versions/ });
    expect(versions.querySelector(".ko-shell-search__detail")?.textContent).toBe(
      "v0.1.0 being built",
    );
    await user.type(within(dialog).getByRole("combobox"), "cancel");
    const project = await within(dialog).findByRole("group", { name: "In the project" });
    const lines = (group: HTMLElement) =>
      within(group)
        .getAllByRole("option")
        .map((option) =>
          [".ko-shell-search__title", ".ko-shell-search__detail"]
            .map((part) => option.querySelector(part)?.textContent)
            .filter(Boolean)
            .join(" / "),
        );
    expect(lines(project)).toEqual(["TK-1 · Cancel / Tickets › Sprint 2", "F-3 · Cancel"]);
    const apps = within(dialog).getByRole("group", { name: "Apps" });
    expect(lines(apps)).toEqual(["Tickets / Sprint 2 · 9 of 14 done"]);
  });

  it("closes on Escape with focus back where it was, and asks Koklo", async () => {
    const user = userEvent.setup();
    renderShell();
    const opener = screen.getByRole("button", { name: "Search (⌘K)" });
    await user.click(opener);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));

    await user.click(opener);
    await user.type(screen.getByRole("combobox"), "zzz");
    await new Promise((resolve) => setTimeout(resolve, SEARCH_DEBOUNCE));
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(1);
    await user.keyboard("{Enter}");
    expect(screen.getByRole("complementary", { name: "Koklo" })).toBeTruthy();
  });
});

describe("desktop right-click and shortcuts (KO-011)", () => {
  it("offers to edit the widgets and add an app when the host does, never to a client", async () => {
    const onEditWidgets = vi.fn();
    const desktopMenu = { onEditWidgets, onAddApp: vi.fn() };
    const items = async () => {
      fireEvent.contextMenu(screen.getByRole("main", { name: "Desktop" }));
      const menu = await screen.findByRole("menu", { name: "Desktop" });
      return within(menu).getAllByRole("menuitem");
    };
    const { unmount } = renderShell({ account: account(), desktopMenu });
    const team = await items();
    expect(team.map((item) => item.textContent)).toEqual([
      "wallpaperChange wallpaper",
      "dashboard_customizeEdit widgets",
      "add_circleAdd an app",
      "tuneDesktop settings",
    ]);
    fireEvent.click(team[1] as HTMLElement);
    expect(onEditWidgets).toHaveBeenCalled();
    unmount();
    renderShell({ account: account({ kind: "client" }), desktopMenu });
    expect((await items()).map((item) => item.textContent)).toEqual([
      "wallpaperChange wallpaper",
      "tuneMy account",
    ]);
  });

  it("changes the wallpaper in Settings › Appearance", async () => {
    const user = userEvent.setup();
    const { onWindowsChange, rerenderShell } = renderShell({ account: account() });
    fireEvent.contextMenu(screen.getByRole("main", { name: "Desktop" }), {
      clientX: 700,
      clientY: 330,
    });
    const menu = await screen.findByRole("menu", { name: "Desktop" });
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["wallpaperChange wallpaper", "tuneDesktop settings"]);
    await user.click(within(menu).getByRole("menuitem", { name: /Change wallpaper/ }));
    expect(onWindowsChange).toHaveBeenLastCalledWith({ w: "settings", f: "settings" });
    rerenderShell();
    expect(await screen.findByText("settings /appearance")).toBeTruthy();
  });

  it("says My account to a client, and opens Settings with ⌘,", async () => {
    const { onWindowsChange } = renderShell({ account: account({ kind: "client" }) });
    fireEvent.contextMenu(screen.getByRole("main", { name: "Desktop" }));
    const menu = await screen.findByRole("menu", { name: "Desktop" });
    expect(within(menu).getByRole("menuitem", { name: /My account/ })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.keyDown(document, { key: ",", ctrlKey: true });
    expect(onWindowsChange).toHaveBeenLastCalledWith({ w: "settings", f: "settings" });
  });
});
