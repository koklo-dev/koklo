import { useCallback, useEffect, useRef, useState } from "react";
import type { ModuleHost } from "../module-host.tsx";

export interface Read<Value> {
  /** What was last read, kept on screen while the next read runs. */
  readonly value: Value | undefined;
  /** The key `value` was read for: a page shows it only for its own key. */
  readonly readFor: string | undefined;
  /** The last read failed: the message key of the operation's failure, or `failed` for any other error. */
  readonly error: string | undefined;
  reload(): void;
}

/**
 * Reads `read()` each time `key` changes, and again after the desktop says something changed (`host.onChanged`). An
 * answer that arrives after a newer read started is dropped. `key` undefined reads nothing.
 */
export function useRead<Value>(
  host: ModuleHost,
  key: string | undefined,
  read: () => Promise<Value>,
): Read<Value> {
  const [state, setState] = useState<{ value?: Value; readFor?: string; error?: string }>({});
  const latest = useRef(0);
  const now = useRef(read);
  now.current = read;
  const reload = useCallback(() => {
    if (key === undefined) return;
    latest.current += 1;
    const mine = latest.current;
    setState((before) => ({ ...before, error: undefined }));
    now.current().then(
      (value) => mine === latest.current && setState({ value, readFor: key }),
      (error: unknown) =>
        mine === latest.current &&
        setState((before) => ({ ...before, error: host.errorOf(error)?.key ?? "failed" })),
    );
  }, [host, key]);
  useEffect(() => reload(), [reload]);
  useEffect(() => host.onChanged?.(reload), [host.onChanged, reload]);
  return { value: state.value, readFor: state.readFor, error: state.error, reload };
}
