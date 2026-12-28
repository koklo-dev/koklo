import type { AnyModule } from "@koklo/kit";
import { desktopCatalog, parseWindows, type WindowsParams } from "@koklo/shell";
import { useEffect } from "react";

/**
 * Removes `at` from the address unless the window in front keeps its page there (`pathInUrl`), as any unknown search
 * key is removed. Waits for `ready`: until the modules are known, nobody can say.
 */
export function useDropStrayPage(
  windows: WindowsParams,
  modules: readonly AnyModule[],
  ready: boolean,
  drop: () => void,
) {
  const { w, f, at } = windows;
  useEffect(() => {
    if (!ready || at === undefined) return;
    const catalog = desktopCatalog(modules);
    const { focused } = parseWindows({ w, f }, (key) => catalog.find(key) !== undefined);
    if (!focused || catalog.find(focused)?.app.pathInUrl !== true) drop();
  }, [w, f, at, modules, ready, drop]);
}
