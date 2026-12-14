import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createConnectionMonitor, isUnreachable } from "../src/lib/connection.ts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function monitorWith(answers: boolean[]) {
  const probe = vi.fn(async () => answers.shift() ?? true);
  const monitor = createConnectionMonitor({ probe, delays: [1_000, 2_000, 4_000] });
  const changes: string[] = [];
  monitor.subscribe(() => changes.push(monitor.state()));
  const restored = vi.fn();
  monitor.onRestored(restored);
  return { monitor, probe, changes, restored };
}

describe("the connection to the API (KO-028)", () => {
  it("is lost when a request fails, then checked again further and further apart until it is back", async () => {
    const { monitor, probe, changes, restored } = monitorWith([false, false, false, true]);
    monitor.failed();
    expect(monitor.state()).toBe("lost");

    await vi.advanceTimersByTimeAsync(1_000);
    expect(probe).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(probe).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(probe).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(probe).toHaveBeenCalledTimes(3);
    expect(monitor.state()).toBe("lost");
    // The last delay repeats.
    await vi.advanceTimersByTimeAsync(4_000);
    expect(probe).toHaveBeenCalledTimes(4);
    expect(monitor.state()).toBe("online");
    expect(changes).toEqual(["lost", "online"]);
    expect(restored).toHaveBeenCalledTimes(1);
  });

  it("is back as soon as a request reaches the API, and starts again from the shortest delay", async () => {
    const { monitor, probe } = monitorWith([false, false]);
    monitor.failed();
    await vi.advanceTimersByTimeAsync(1_000);
    monitor.reached();
    expect(monitor.state()).toBe("online");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(probe).toHaveBeenCalledTimes(1);
    monitor.failed();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it("checks a dropped event stream once, and stays online when the API answers", async () => {
    const { monitor, probe, changes } = monitorWith([true, false]);
    monitor.check();
    await vi.advanceTimersByTimeAsync(0);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(changes).toEqual([]);
    monitor.check();
    await vi.advanceTimersByTimeAsync(0);
    expect(monitor.state()).toBe("lost");
  });

  it("tries at once when the browser says the network is back", async () => {
    const { monitor, probe } = monitorWith([false, true]);
    monitor.failed();
    monitor.retryNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(probe).toHaveBeenCalledTimes(1);
    monitor.retryNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(monitor.state()).toBe("online");
  });

  it("counts a gateway error as out of reach only when the API did not answer it", () => {
    expect(isUnreachable(new Response(null, { status: 502 }))).toBe(true);
    expect(isUnreachable(new Response(null, { status: 504 }))).toBe(true);
    expect(
      isUnreachable(new Response(null, { status: 503, headers: { "koklo-request-id": "x" } })),
    ).toBe(false);
    expect(isUnreachable(new Response(null, { status: 429 }))).toBe(false);
    expect(isUnreachable(new Response(null, { status: 500 }))).toBe(false);
  });
});
