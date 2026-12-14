import { REQUEST_ID_HEADER, requestIdOf } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";

/** Every call to the API, as the screen sends it; `answer` decides what the API does with the next one. */
const api = vi.hoisted(() => {
  const state = {
    sent: [] as Headers[],
    answer: "ok" as "ok" | "down" | "gateway",
  };
  globalThis.fetch = async (request: RequestInfo | URL) => {
    if (request instanceof Request) state.sent.push(new Headers(request.headers));
    if (state.answer === "down") throw new TypeError("Failed to fetch");
    if (state.answer === "gateway") return new Response("Bad gateway", { status: 502 });
    return Response.json({ json: { items: [], unread: 0, hasMore: false } });
  };
  return state;
});

const { client } = await import("../src/lib/api.ts");
const { connection } = await import("../src/lib/connection.ts");

describe("the screen's calls carry a correlation id (KO-028)", () => {
  it("send a new id with each call", async () => {
    await client.notifications.list({ limit: 20 });
    await client.notifications.list({ limit: 20 });
    const [first, second] = api.sent.slice(-2).map((headers) => headers.get(REQUEST_ID_HEADER));
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(second).toMatch(/^[0-9a-f]{32}$/);
    expect(first).not.toBe(second);
    expect(connection.state()).toBe("online");
  });

  it("keep the id on the error of a call that could not reach the API, and say the connection is lost", async () => {
    api.answer = "down";
    const error = await client.notifications.list({ limit: 20 }).catch((caught) => caught);
    expect(requestIdOf(error)).toBe(api.sent.at(-1)?.get(REQUEST_ID_HEADER));
    expect(connection.state()).toBe("lost");

    api.answer = "ok";
    await client.notifications.list({ limit: 20 });
    expect(connection.state()).toBe("online");

    api.answer = "gateway";
    await client.notifications.list({ limit: 20 }).catch(() => undefined);
    expect(connection.state()).toBe("lost");
    api.answer = "ok";
    await client.notifications.list({ limit: 20 });
    expect(connection.state()).toBe("online");
  });
});
