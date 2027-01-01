import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FRAMING_SETTLE, useProjectEvents } from "./events.ts";
import { framingKey } from "./framing-key.ts";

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

describe("the project's events (KO-509)", () => {
  it("reads the Framing overview once after a burst of changes, not once per change", () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    renderHook(() => useProjectEvents(PROJECT), { wrapper });
    const source = FakeEventSource.last as FakeEventSource;
    const framingReads = () =>
      invalidate.mock.calls.filter(
        ([filters]) => JSON.stringify(filters?.queryKey) === JSON.stringify(framingKey(PROJECT)),
      ).length;
    // Koklo writes a group: one event per feature, then the deliverable's state.
    act(() => {
      for (let feature = 0; feature < 12; feature += 1)
        source.send("entity.changed", {
          type: "entity.changed",
          projectId: PROJECT,
          kind: "feature",
        });
      source.send("framing.changed", { type: "framing.changed", projectId: PROJECT });
    });
    expect(framingReads()).toBe(0);
    act(() => vi.advanceTimersByTime(FRAMING_SETTLE));
    expect(framingReads()).toBe(1);
  });

  it("tells the module windows once after a burst of module events (KO-804: a drawing's steps)", () => {
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const told = vi.fn();
    renderHook(() => useProjectEvents(PROJECT, undefined, undefined, told), { wrapper });
    const source = FakeEventSource.last as FakeEventSource;
    act(() => {
      for (const name of ["mockups.drawingChanged", "mockups.revised"])
        source.send("module.event", { type: "module.event", name, projectId: PROJECT });
    });
    expect(told).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(FRAMING_SETTLE));
    expect(told).toHaveBeenCalledTimes(1);
  });
});
