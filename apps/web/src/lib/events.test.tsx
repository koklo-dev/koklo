import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connection } from "./connection.ts";
import { dependentsOf, FRAMING_SETTLE, REFRESH_EVERY, useProjectEvents } from "./events.ts";
import { sharedQuery, sharedRead } from "./shared-reads.ts";

/** The project's event stream, faked: the test sends the events the server would. */
class FakeEventSource {
  static last: FakeEventSource | undefined;
  readonly listeners = new Map<string, ((event: MessageEvent<string>) => void)[]>();
  readyState = 1;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    FakeEventSource.last = this;
  }
  addEventListener(type: string, listener: (event: MessageEvent<string>) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  send(type: string, data: unknown) {
    for (const listener of this.listeners.get(type) ?? [])
      listener({ data: JSON.stringify(data) } as MessageEvent<string>);
  }
  close() {}
}

const PROJECT = "00000000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The requests a burst made, by operation: what the API would have counted against the person's limit. */
function fakeApi() {
  const requests: string[] = [];
  const call = (operationId: string, _input: unknown) => {
    requests.push(operationId);
    return Promise.resolve({ operationId, at: requests.length });
  };
  return { requests, call, count: (id: string) => requests.filter((r) => r === id).length };
}

/**
 * The desktop with three windows open, as `desktop.tsx` wires them: the Framing tile reads `framing.overview` (a query),
 * the Framing folder reads it too, the Review reads `review.overview` and the Versions window `versions.list`, and a
 * Tickets window `tickets.overview`; each window reads again when told (`onChanged`), through the shared reads.
 */
function desktop(
  api: ReturnType<typeof fakeApi>,
  dependents?: ReadonlyMap<string, readonly string[]>,
) {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const windows: Record<string, readonly [string, unknown][]> = {
    folder: [["framing.overview", { projectId: PROJECT }]],
    review: [
      ["review.overview", { projectId: PROJECT }],
      ["framing.overview", { projectId: PROJECT }],
    ],
    versions: [["versions.list", { projectId: PROJECT }]],
    tickets: [["tickets.overview", { projectId: PROJECT }]],
    ...(dependents
      ? { acceptance: [["acceptance.overview", { projectId: PROJECT }]] as const }
      : {}),
  };
  const readAll = () => {
    for (const reads of Object.values(windows))
      for (const [id, input] of reads) void sharedRead(queryClient, id, input, api.call);
  };
  const rendered = renderHook(
    () => {
      useQuery(sharedQuery("framing.overview", { projectId: PROJECT }, api.call));
      return useProjectEvents(PROJECT, undefined, readAll, dependents);
    },
    { wrapper },
  );
  readAll();
  return { queryClient, rendered, source: FakeEventSource.last as FakeEventSource };
}

/** Lets the fake API's answers settle (a few turns: an answer may start another read). */
const answered = () =>
  act(async () => {
    for (let turn = 0; turn < 5; turn += 1) await vi.advanceTimersByTimeAsync(0);
  });

describe("the project's events (KO-509, KO-1280)", () => {
  it("reads the Framing overview once after a burst of 20 changes, with three windows open", async () => {
    const api = fakeApi();
    const { source } = desktop(api);
    await answered();
    expect(api.count("framing.overview")).toBe(1);
    api.requests.length = 0;
    act(() => {
      for (let feature = 0; feature < 20; feature += 1)
        source.send("entity.changed", {
          type: "entity.changed",
          projectId: PROJECT,
          kind: "feature",
        });
    });
    await act(async () => await vi.advanceTimersByTimeAsync(FRAMING_SETTLE - 1));
    expect(api.requests).toEqual([]);
    await act(async () => await vi.advanceTimersByTimeAsync(1));
    await answered();
    expect(api.requests).toEqual(["framing.overview"]);
  });

  it("reads once for all the windows after a deliverable is frozen", async () => {
    const api = fakeApi();
    const { source } = desktop(api);
    await answered();
    api.requests.length = 0;
    act(() => {
      for (let feature = 0; feature < 12; feature += 1)
        source.send("entity.changed", {
          type: "entity.changed",
          projectId: PROJECT,
          kind: "feature",
        });
      source.send("framing.changed", { type: "framing.changed", projectId: PROJECT });
    });
    await act(async () => await vi.advanceTimersByTimeAsync(FRAMING_SETTLE));
    await answered();
    expect([...api.requests].sort()).toEqual([
      "framing.overview",
      "review.overview",
      "tickets.overview",
      "versions.list",
    ]);
  });

  it("reads again only the emitting module's reads after 20 module events", async () => {
    const api = fakeApi();
    const { source } = desktop(api);
    await answered();
    api.requests.length = 0;
    act(() => {
      for (let step = 0; step < 20; step += 1)
        source.send("module.event", {
          type: "module.event",
          name: "tickets.changed",
          module: "tickets",
          projectId: PROJECT,
        });
    });
    await act(async () => await vi.advanceTimersByTimeAsync(FRAMING_SETTLE));
    await answered();
    expect(api.requests).toEqual(["tickets.overview"]);
  });

  it("reads again, once, the reads of the modules that require the emitter (KO-1061)", async () => {
    const api = fakeApi();
    const dependents = dependentsOf([
      { id: "tickets", requires: ["versions"] },
      { id: "acceptance", requires: ["versions", "tickets"] },
      { id: "delivery", requires: ["acceptance"] },
    ]);
    expect(dependents.get("tickets")).toEqual(["acceptance", "delivery"]);
    const { source } = desktop(api, dependents);
    await answered();
    api.requests.length = 0;
    act(() => {
      for (let step = 0; step < 5; step += 1)
        source.send("module.event", {
          type: "module.event",
          name: "tickets.changed",
          module: "tickets",
          projectId: PROJECT,
        });
    });
    await act(async () => await vi.advanceTimersByTimeAsync(FRAMING_SETTLE));
    await answered();
    expect([...api.requests].sort()).toEqual(["acceptance.overview", "tickets.overview"]);
  });

  it("gathers the changes of a second into one read while they keep coming", async () => {
    const api = fakeApi();
    const { source } = desktop(api);
    await answered();
    api.requests.length = 0;
    const event = { type: "module.event", name: "tickets.changed", module: "tickets" };
    act(() => source.send("module.event", { ...event, projectId: PROJECT }));
    await act(async () => await vi.advanceTimersByTimeAsync(FRAMING_SETTLE));
    await answered();
    expect(api.count("tickets.overview")).toBe(1);
    // Another step 300 ms later waits for the second to end.
    await act(async () => await vi.advanceTimersByTimeAsync(300));
    act(() => source.send("module.event", { ...event, projectId: PROJECT }));
    await act(async () => await vi.advanceTimersByTimeAsync(FRAMING_SETTLE));
    expect(api.count("tickets.overview")).toBe(1);
    await act(async () => await vi.advanceTimersByTimeAsync(REFRESH_EVERY));
    await answered();
    expect(api.count("tickets.overview")).toBe(2);
  });

  it("does not read again what the window that made a change has just read", async () => {
    const api = fakeApi();
    const { queryClient, rendered } = desktop(api);
    await answered();
    api.requests.length = 0;
    // The Review accepts a group: its window says so, reads its overview at once, then the change's events arrive.
    act(() => rendered.result.current());
    await act(async () => await vi.advanceTimersByTimeAsync(1));
    void sharedRead(queryClient, "review.overview", { projectId: PROJECT }, api.call);
    await answered();
    await act(async () => await vi.advanceTimersByTimeAsync(FRAMING_SETTLE));
    await answered();
    expect(api.count("review.overview")).toBe(1);
  });

  it("tells the module windows once after a burst of module events (KO-804: a drawing's steps)", () => {
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const told = vi.fn();
    renderHook(() => useProjectEvents(PROJECT, undefined, told), { wrapper });
    const source = FakeEventSource.last as FakeEventSource;
    act(() => {
      for (const name of ["mockups.drawingChanged", "mockups.revised"])
        source.send("module.event", {
          type: "module.event",
          name,
          module: "mockups",
          projectId: PROJECT,
        });
    });
    expect(told).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(FRAMING_SETTLE));
    expect(told).toHaveBeenCalledTimes(1);
  });

  it("reads everything shown again once, when the connection comes back", async () => {
    const api = fakeApi();
    desktop(api);
    await answered();
    api.requests.length = 0;
    act(() => {
      connection.failed();
      connection.reached();
    });
    await answered();
    expect([...api.requests].sort()).toEqual([
      "framing.overview",
      "review.overview",
      "tickets.overview",
      "versions.list",
    ]);
  });
});
