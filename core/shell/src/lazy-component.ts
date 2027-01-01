import type { LoadComponent } from "@koklo/kit";
import { type ComponentType, lazy } from "react";

const cache = new WeakMap<LoadComponent, ComponentType<object>>();

/**
 * True for the browser's error when a file of the app cannot be imported any more: after a deployment, a page opened
 * before it still names the files of the old build, and the server no longer has them. Only a reload of the page
 * fixes it, so the error state offers that instead of loading the app again.
 */
export function isStaleChunkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(
    error.message,
  );
}

/**
 * The component behind a manifest's `load`: the loaded file's default export. One lazy component per loader, so a
 * window or widget keeps its state across renders of the desktop.
 */
export function lazyComponent<Props extends object>(load: LoadComponent): ComponentType<Props> {
  let component = cache.get(load);
  if (!component) {
    component = lazy(async () => {
      const loaded = (await load()) as { default?: unknown } | null;
      const screen = loaded?.default;
      if (typeof screen !== "function" && (typeof screen !== "object" || screen === null)) {
        throw new Error(
          "A module screen must be the default export of the file its loader imports.",
        );
      }
      return { default: screen as ComponentType<object> };
    });
    cache.set(load, component);
  }
  return component as ComponentType<Props>;
}

/** Forgets the component behind a loader, so the next render loads it again (after a failed load, KO-028). */
export function forgetComponent(load: LoadComponent): void {
  cache.delete(load);
}
