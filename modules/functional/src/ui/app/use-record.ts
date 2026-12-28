import { useModuleHost } from "@koklo/shell";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  type DraftStorage,
  type RecordPorts,
  RecordSession,
  type Versioned,
} from "./record-session.ts";

/** The browser's local storage, or nothing where it is blocked. */
function draftStorage(): DraftStorage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * The session of an element for as long as the screen shows it; leaving it saves what was typed, and closing the tab
 * while something is unsaved asks first.
 */
export function useRecord<Value>(
  id: string,
  server: Versioned<Value>,
  ports: Pick<RecordPorts<Value>, "save" | "read" | "valid">,
) {
  const host = useModuleHost();
  const latest = useRef(ports);
  latest.current = ports;
  const [session] = useState(
    () =>
      new RecordSession<Value>(
        {
          save: (value, base) => latest.current.save(value, base),
          read: () => latest.current.read(),
          valid: (value) => latest.current.valid(value),
          keyOf: (error) => host.errorOf(error)?.key,
          storage: draftStorage(),
          draftKey: `koklo.functional.draft:${host.projectId}:${id}`,
        },
        server,
      ),
  );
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
