import { defineModule } from "@koklo/kit";
import { ORPCError } from "@orpc/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { callOperation } from "../src/lib/api.ts";
import { useFramingTile } from "../src/os/framing-tile.ts";

vi.mock("../src/lib/api.ts", () => ({ callOperation: vi.fn() }));

const framing = defineModule({
  id: "framing",
  name: "Framing",
  color: "#3b82f6",
  spaces: ["product"],
  permissions: [],
  operations: [],
});

afterEach(cleanup);

function tile(answer: () => Promise<unknown>) {
  vi.mocked(callOperation).mockImplementation(answer);
  const client = new QueryClient();
  const hook = renderHook(() => useFramingTile("p1", [framing], (key) => key), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  return { ...hook, client };
}

describe("when the desktop shows the Framing tile (KO-402)", () => {
  it("leaves it out while the framing loads", () => {
    const { result } = tile(() => new Promise(() => {}));
    expect(result.current.hidden).toBe(true);
  });

  it("leaves it out when the server refuses the person", async () => {
    const { result, client } = tile(async () => {
      throw new ORPCError("FORBIDDEN");
    });
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(result.current.hidden).toBe(true);
  });

  it("shows it once the framing is read", async () => {
    const { result } = tile(async () => ({ frozen: 0, total: 7, deliverables: [] }));
    await waitFor(() => expect(result.current.hidden).toBe(false));
  });
});
