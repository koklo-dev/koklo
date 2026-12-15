import { ContextMenu, type MenuEntry } from "@koklo/ui";
import type { ReactElement } from "react";
import { useShellInternals } from "../shell-context.tsx";

/** The settings page Change wallpaper opens (Settings › Appearance). */
export const APPEARANCE_PATH = "/appearance";

/** What the host lets people do from the desktop's menu, beyond the wallpaper and Settings. */
export interface DesktopMenuActions {
  /** "Modifier les widgets": the desktop's widgets become editable. */
  onEditWidgets?: () => void;
  /** "Ajouter une app": the catalog. */
  onAddApp?: () => void;
}

/**
 * Right-click on the desktop (FinMenuBureau): change the wallpaper, edit the widgets and add an app when the host
 * offers them, then the desktop's settings (My account for a client, who has neither widgets nor apps to add). Only on
 * the desktop itself: a window keeps its own right-click.
 */
export function DesktopMenu({
  children,
  client,
  actions = {},
}: {
  children: ReactElement;
  client: boolean;
  actions?: DesktopMenuActions;
}) {
  const { m, layer, openApp, settingsApp } = useShellInternals();
  if (!settingsApp) return children;
  const { onEditWidgets, onAddApp } = client ? {} : actions;
  const entries: MenuEntry[] = [
    {
      id: "wallpaper",
      icon: "wallpaper",
      label: m["shell.desktopMenu.wallpaper"](),
      onSelect: () => openApp(settingsApp, APPEARANCE_PATH),
    },
    ...(onEditWidgets
      ? [
          {
            id: "widgets",
            icon: "dashboard_customize",
            label: m["shell.desktopMenu.widgets"](),
            onSelect: onEditWidgets,
          },
        ]
      : []),
    ...(onAddApp
      ? [
          {
            id: "add-app",
            icon: "add_circle",
            label: m["shell.desktopMenu.addApp"](),
            onSelect: onAddApp,
          },
        ]
      : []),
    { kind: "separator", id: "separator" },
    {
      id: "settings",
      icon: "tune",
      label: client ? m["shell.account.myAccount"]() : m["shell.desktopMenu.settings"](),
      onSelect: () => openApp(settingsApp),
    },
  ];
  return (
    <ContextMenu
      label={m["shell.desktopMenu.label"]()}
      entries={entries}
      container={layer}
      className="ko-shell-desktop-menu"
    >
      {children}
    </ContextMenu>
  );
}
