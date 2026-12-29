import type { AvailabilityStep, Translate } from "@koklo/kit";
import { createContext, useContext } from "react";
import type { ShellMessages } from "./i18n.ts";
import type { DesktopApp, DesktopCatalog } from "./state/desktop-catalog.ts";

/** What apps, widgets and top bar slots can ask of the desktop. */
export interface ShellApi {
  /** Opens an app's window, or brings it back from the dock, and puts it in front; `path` goes to a page of it. */
  openApp(key: string, path?: string): void;
  /**
   * Whether the desktop holds that app for the person: its module is enabled on the instance and they may open it. A
   * window links to another app's page only then (the Functional spec to the Review, KO-504).
   */
  hasApp(key: string): boolean;
  closeApp(key: string): void;
  /** Minimizes every window. */
  showDesktop(): void;
  /**
   * The panel open over the desktop (Koklo, notifications…). While one is open, hidden bars stay as they are. Koklo
   * docked as a small window or beside a window stays on the desktop under another panel that opens over it, and
   * `closePanel` brings it back to the top.
   */
  readonly panel: string | null;
  openPanel(id: string): void;
  closePanel(): void;
  /** Where windows of the host (a dialog over the desktop) are mounted: inside the shell, so they follow its theme. */
  readonly layer: HTMLElement | null;
}

export interface ShellInternals extends ShellApi {
  /** Koklo is on the desktop: the top panel, or docked under the one that is. */
  readonly kokloShown: boolean;
  /** Closes Koklo whatever stands over it, and ends its enlarged view. */
  closeKoklo(): void;
  readonly m: ShellMessages;
  readonly t: Translate;
  readonly catalog: DesktopCatalog;
  readonly direction: "ltr" | "rtl";
  readonly locale: string;
  /** The app of Settings (fixed at the end of the dock), opened by ⌘, and the quick actions. */
  readonly settingsApp: string | undefined;
  /** The step an app still waits for (it opens on its coming-up screen), `undefined` once it is available. */
  comingUp(entry: DesktopApp): AvailabilityStep | undefined;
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
