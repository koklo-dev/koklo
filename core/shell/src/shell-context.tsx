import type { Translate } from "@koklo/kit";
import { createContext, useContext } from "react";
import type { ShellMessages } from "./i18n.ts";
import type { DesktopCatalog } from "./state/desktop-catalog.ts";

/** What apps, widgets and top bar slots can ask of the desktop. */
export interface ShellApi {
  /** Opens an app's window, or brings it back from the dock, and puts it in front. */
  openApp(key: string): void;
  closeApp(key: string): void;
  /** Minimizes every window. */
  showDesktop(): void;
  /** The panel open over the desktop (Koklo, notifications…). While one is open, hidden bars stay as they are. */
  readonly panel: string | null;
  openPanel(id: string): void;
  closePanel(): void;
}

export interface ShellInternals extends ShellApi {
  readonly m: ShellMessages;
  readonly t: Translate;
  readonly catalog: DesktopCatalog;
  readonly direction: "ltr" | "rtl";
}

export const ShellContext = createContext<ShellInternals | null>(null);

export function useShellInternals(): ShellInternals {
  const value = useContext(ShellContext);
  if (!value) throw new Error("Shell components must be rendered inside <Shell>.");
  return value;
}

/** The desktop's actions, for module screens and top bar slots rendered inside `<Shell>`. */
export function useShell(): ShellApi {
  return useShellInternals();
}
