import { ContextMenu, type MenuEntry } from "@koklo/ui";
import type { ReactElement } from "react";
import { useShellInternals } from "../shell-context.tsx";

/** The settings page Change wallpaper opens (Settings › Appearance). */
export const APPEARANCE_PATH = "/appearance";

/**
 * Right-click on the desktop (FinMenuBureau): change the wallpaper, then Settings (My account for a client). Only on
 * the desktop itself: a window keeps its own right-click.
 */
export function DesktopMenu({ children, client }: { children: ReactElement; client: boolean }) {
  const { m, layer, openApp, settingsApp } = useShellInternals();
  if (!settingsApp) return children;
  const entries: MenuEntry[] = [
    {
      id: "wallpaper",
      icon: "wallpaper",
      label: m["shell.desktopMenu.wallpaper"](),
      onSelect: () => openApp(settingsApp, APPEARANCE_PATH),
    },
    { kind: "separator", id: "separator" },
    {
      id: "settings",
      icon: "tune",
      label: client ? m["shell.account.myAccount"]() : m["shell.account.settings"](),
      onSelect: () => openApp(settingsApp),
    },
  ];
  return (
    <ContextMenu label={m["shell.desktopMenu.label"]()} entries={entries} container={layer}>
      {children}
    </ContextMenu>
  );
}
