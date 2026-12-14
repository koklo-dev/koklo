import { REQUEST_ID_HEADER } from "@koklo/kit";
import { useSyncExternalStore } from "react";

/** `lost`: the API does not answer; the screen keeps what is open and tries again by itself. */
export type ConnectionState = "online" | "lost";

/** Waits between two checks while the connection is lost: 1 s, 2 s, 4 s, 8 s, then every 10 s. */
export const RECONNECT_DELAYS = [1_000, 2_000, 4_000, 8_000, 10_000] as const;

/** Answers from a web server whose API is down (Caddy, the Vite proxy): the API itself never sends them. */
const UNREACHABLE = new Set([502, 503, 504]);

/** True when a response says the API is out of reach rather than answering with an error of its own. */
export function isUnreachable(response: Response): boolean {
  return UNREACHABLE.has(response.status) && !response.headers.has(REQUEST_ID_HEADER);
}

export interface ConnectionOptions {
  /** Asks the API whether it is back: true when it answers. */
  probe(): Promise<boolean>;
  readonly delays?: readonly number[];
}

export interface ConnectionMonitor {
  state(): ConnectionState;
  subscribe(listener: () => void): () => void;
  /** Called when the connection comes back after it was lost: reload what failed, reopen the event stream. */
  onRestored(listener: () => void): () => void;
  /** A request reached the API. */
  reached(): void;
  /** A request could not reach the API: the banner shows and checks start, further and further apart. */
  failed(): void;
  /** Something looks wrong (the event stream dropped): check once now, and count it as lost if the API is silent. */
  check(): void;
  /** Checks now, without waiting for the next delay (the browser says the network is back). */
  retryNow(): void;
}

/**
 * Whether the API answers (KO-028). One per tab: requests and the event stream report to it; while it is lost it asks
 * the API again with growing delays and says when it is back. Windows stay open meanwhile, so what a person was
 * typing is still there.
 */
export function createConnectionMonitor(options: ConnectionOptions): ConnectionMonitor {
  const delays = options.delays ?? RECONNECT_DELAYS;
  const listeners = new Set<() => void>();
  const restored = new Set<() => void>();
  let state: ConnectionState = "online";
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let probing = false;

  const set = (next: ConnectionState) => {
    if (next === state) return;
    state = next;
    for (const listener of listeners) listener();
    if (next === "online") for (const listener of restored) listener();
  };
  const back = () => {
    clearTimeout(timer);
    timer = undefined;
    attempt = 0;
    set("online");
  };
  const schedule = () => {
    if (timer !== undefined) return;
    const delay = delays[Math.min(attempt, delays.length - 1)] ?? 10_000;
    attempt += 1;
    timer = setTimeout(() => {
      timer = undefined;
      void probe();
    }, delay);
  };
  const probe = async () => {
    if (probing) return;
    probing = true;
    const ok = await options.probe().catch(() => false);
    probing = false;
    if (ok) back();
    else {
      set("lost");
      schedule();
    }
  };

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onRestored(listener) {
      restored.add(listener);
      return () => restored.delete(listener);
    },
    reached: back,
    failed() {
      set("lost");
      schedule();
    },
    check() {
      if (state === "online") void probe();
    },
    retryNow() {
      clearTimeout(timer);
      timer = undefined;
      void probe();
    },
  };
}

/** The API's health check, behind the same web server as the screen; a slow answer counts as none. */
async function apiAnswers(): Promise<boolean> {
  try {
    const response = await fetch("/api/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** The tab's connection to the API. */
export const connection = createConnectionMonitor({ probe: apiAnswers });

if (typeof window !== "undefined") {
  // The browser knows first when the network goes: no need to wait for a request to fail.
  window.addEventListener("offline", () => connection.failed());
  window.addEventListener("online", () => connection.retryNow());
}

/** The connection's state, for the screen: the desktop shows the banner while it is `lost`. */
export function useConnection(monitor: ConnectionMonitor = connection): ConnectionState {
  return useSyncExternalStore(monitor.subscribe, monitor.state, monitor.state);
}
