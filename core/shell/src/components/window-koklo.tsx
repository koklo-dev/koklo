import { createContext, useContext, useEffect } from "react";

/**
 * What a window's screen tells Koklo about the page it shows (KO-505), beyond its route: what the page is titled and
 * the ids of what it shows. Koklo reads it only to know what "this" means; it grants nothing.
 */
export interface WindowKokloPage {
  /** The title of what the page shows, in the person's language (a group's or a proposal's title). */
  readonly title?: string | undefined;
  /**
   * The ids of what the page shows, named as the module's operations name them, so Koklo can read them:
   * `{ deliverable: "functional", group: "reservation", proposal: "F-016" }`. Names are short camelCase words, ids
   * short plain strings (six at most).
   */
  readonly subject?: Readonly<Record<string, string>> | undefined;
}

/** Sets what the window's page tells Koklo; undefined gives it back. */
export const WindowKokloContext = createContext<
  ((page: WindowKokloPage | undefined) => void) | null
>(null);

/**
 * A screen says what its page shows to Koklo (KO-505): while Koklo stands beside the window or the window is in front,
 * each message to Koklo carries it, so "why these?" means the group open. Given back when the screen leaves; outside a
 * window (a test) it does nothing. Pass undefined while nothing is read yet.
 */
export function useKokloPage(page: WindowKokloPage | undefined): void {
  const set = useContext(WindowKokloContext);
  // One value per content, so a page rendered again with the same ids publishes nothing new.
  const key = page ? JSON.stringify([page.title ?? null, page.subject ?? null]) : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key is the page's content
  useEffect(() => {
    if (!set || !page) return;
    set({
      ...(page.title ? { title: page.title } : {}),
      ...(page.subject ? { subject: page.subject } : {}),
    });
    return () => set(undefined);
  }, [set, key]);
}
