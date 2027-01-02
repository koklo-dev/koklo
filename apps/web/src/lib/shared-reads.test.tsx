import { ORPCError } from "@orpc/client";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  operationKey,
  retryAfterOf,
  retryDelayOf,
  retryQuery,
  sharedQuery,
  sharedRead,
} from "./shared-reads.ts";

const PROJECT = "00000000-0000-4000-8000-000000000001";

/** What the API answers a call refused by the rate limit (`RATE_LIMITED`, `Retry-After: seconds`). */
const refused = (seconds: number) =>
  new ORPCError("TOO_MANY_REQUESTS", {
    data: { key: "kit.error.rateLimited", params: { seconds } },
  });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("a read refused by the rate limit (KO-1280)", () => {
  it("reads the delay the API asks, and refuses to wait a month", () => {
    expect(retryAfterOf(refused(2))).toBe(2);
    expect(retryAfterOf(refused(3600 * 24 * 20))).toBeUndefined();
    expect(retryAfterOf(new ORPCError("FORBIDDEN"))).toBeUndefined();
    expect(retryAfterOf(new Error("offline"))).toBeUndefined();
    expect(retryDelayOf(0, refused(2))).toBe(2000);
    expect(retryDelayOf(1, new Error("offline"))).toBe(2000);
  });

  it("is tried again twice at most, any other failure three times", () => {
    expect([0, 1, 2].map((count) => retryQuery(count, refused(2)))).toEqual([true, true, false]);
    expect([0, 2, 3].map((count) => retryQuery(count, new Error("x")))).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("is tried again after 2 seconds, and the window keeps its data meanwhile", async () => {
    const queryClient = new QueryClient();
    const answers: (() => Promise<unknown>)[] = [
      () => Promise.resolve({ frozen: 1 }),
      () => Promise.reject(refused(2)),
      () => Promise.resolve({ frozen: 2 }),
    ];
    const call = vi.fn(() => (answers.shift() as () => Promise<unknown>)());
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () => useQuery(sharedQuery("framing.overview", { projectId: PROJECT }, call)),
      { wrapper },
    );
    await vi.waitFor(async () => {
      await act(async () => await vi.advanceTimersByTimeAsync(0));
      expect(result.current.data).toEqual({ frozen: 1 });
    });
    await act(async () => {
      void queryClient.invalidateQueries({
        queryKey: operationKey("framing.overview", { projectId: PROJECT }),
      });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(call).toHaveBeenCalledTimes(2);
    await act(async () => await vi.advanceTimersByTimeAsync(1999));
    expect(call).toHaveBeenCalledTimes(2);
    expect(result.current.data).toEqual({ frozen: 1 });
    expect(result.current.isError).toBe(false);
    await act(async () => await vi.advanceTimersByTimeAsync(1));
    expect(call).toHaveBeenCalledTimes(3);
    await vi.waitFor(async () => {
      await act(async () => await vi.advanceTimersByTimeAsync(0));
      expect(result.current.data).toEqual({ frozen: 2 });
    });
  });

  it("gives the last answer when it is still refused after its retries", async () => {
    const queryClient = new QueryClient();
    const call = vi
      .fn<(id: string, input: unknown) => Promise<unknown>>()
      .mockResolvedValueOnce({ groups: 3 })
      .mockRejectedValue(refused(1));
    const input = { projectId: PROJECT };
    await expect(sharedRead(queryClient, "review.overview", input, call)).resolves.toEqual({
      groups: 3,
    });
    await queryClient.invalidateQueries({ queryKey: operationKey("review.overview", input) });
    const again = sharedRead(queryClient, "review.overview", input, call);
    await vi.advanceTimersByTimeAsync(2000);
    await expect(again).resolves.toEqual({ groups: 3 });
    expect(call).toHaveBeenCalledTimes(4);
  });

  it("fails as before when nothing was read yet, or for another refusal", async () => {
    const queryClient = new QueryClient();
    const forbidden = new ORPCError("FORBIDDEN");
    const call = vi.fn(() => Promise.reject(forbidden));
    await expect(
      sharedRead(queryClient, "review.overview", { projectId: PROJECT }, call),
    ).rejects.toBe(forbidden);
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("shares one fetch between the windows asking at once, and keeps it until it changes", async () => {
    const queryClient = new QueryClient();
    const call = vi.fn(() => Promise.resolve({ versions: [] }));
    const input = { projectId: PROJECT };
    await Promise.all([
      sharedRead(queryClient, "versions.list", input, call),
      sharedRead(queryClient, "versions.list", input, call),
      sharedRead(queryClient, "versions.list", input, call),
    ]);
    await sharedRead(queryClient, "versions.list", input, call);
    expect(call).toHaveBeenCalledTimes(1);
  });
});
