import { useModuleHost } from "@koklo/shell";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { IdeaPageState } from "../../domain/pages.ts";
import { type DraftStorage, PageSession } from "./page-session.ts";

/** The browser's local storage, or nothing where it is blocked. */
function draftStorage(): DraftStorage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * The session of a page for as long as the screen shows it; leaving the page saves what was typed, and closing the
 * tab while something is unsaved asks first (the text is also kept as a draft in the browser).
 */
export function usePage(page: IdeaPageState) {
  const host = useModuleHost();
  const [session] = useState(() => {
    const storage = draftStorage();
    return new PageSession(
      {
        projectId: host.projectId ?? "",
        call: host.call,
        keyOf: (error) => host.errorOf(error)?.key,
        ...(storage ? { storage } : {}),
      },
      page,
    );
  });
  useEffect(() => {
    session.start();
    return () => session.dispose();
  }, [session]);
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const unsaved = snapshot.save !== "saved";
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  return { session, ...snapshot };
}
