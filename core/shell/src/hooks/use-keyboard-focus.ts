import { useEffect, useRef } from "react";

type Request = { readonly kind: "into" | "back"; readonly key: string };

/** The window of an app, among the shell's windows. */
export function windowOf(layer: HTMLElement | null, key: string): HTMLElement | undefined {
  if (!layer) return undefined;
  return [...layer.querySelectorAll<HTMLElement>(".ko-shell-window")].find(
    (element) => element.dataset.app === key,
  );
}

/** Where focus goes when the windows give nothing back: the window in front, else the desktop. */
export function contentOf(layer: HTMLElement | null): HTMLElement | undefined {
  return (
    layer?.querySelector<HTMLElement>(".ko-shell-window.is-focused") ??
    layer?.querySelector<HTMLElement>(".ko-shell-desktop") ??
    undefined
  );
}

const reachable = (element: HTMLElement | undefined): element is HTMLElement =>
  element !== undefined && element.isConnected && element.closest("[inert]") === null;

/**
 * Keyboard focus around windows (KO-025): a window that opens takes focus, so the next Tab is inside it; a window
 * that closes or goes to the dock gives focus back to what opened it (the desktop tile, the dock button), or to the
 * window now in front, or to the desktop. Requests are carried out once the shell has drawn the change.
 */
export function useKeyboardFocus(
  layer: HTMLElement | null,
  /** Where focus goes, before the window in front, when what opened the window is gone (the dock's button is). */
  fallbackOf?: (key: string) => HTMLElement | undefined,
) {
  const openers = useRef(new Map<string, HTMLElement>());
  const pending = useRef<Request | null>(null);

  useEffect(() => {
    const request = pending.current;
    if (!request || !layer) return;
    const window = windowOf(layer, request.key);
    if (request.kind === "into") {
      if (!window) return;
      pending.current = null;
      if (!window.contains(document.activeElement)) window.focus({ preventScroll: true });
      return;
    }
    if (window) return;
    pending.current = null;
    const opener = openers.current.get(request.key);
    openers.current.delete(request.key);
    const fallback = fallbackOf?.(request.key);
    const target = reachable(opener) ? opener : reachable(fallback) ? fallback : contentOf(layer);
    target?.focus({ preventScroll: true });
  });

  const into = (key: string) => {
    const window = windowOf(layer, key);
    if (window) {
      // Already drawn: focus it now, the shell may not draw again.
      pending.current = null;
      if (!window.contains(document.activeElement)) window.focus({ preventScroll: true });
    } else pending.current = { kind: "into", key };
  };

  return {
    /** An app's window is opening or coming to the front: remember what had focus, then focus the window. */
    opening(key: string, opener?: HTMLElement) {
      const active = opener ?? document.activeElement;
      if (
        active instanceof HTMLElement &&
        active !== document.body &&
        !windowOf(layer, key)?.contains(active)
      )
        openers.current.set(key, active);
      into(key);
    },
    /** A window came to the front by the keyboard: focus it. */
    focusWindow: into,
    /** An app's window is closing or going to the dock: focus goes back once it is gone. */
    leaving(key: string) {
      pending.current = { kind: "back", key };
    },
  };
}
