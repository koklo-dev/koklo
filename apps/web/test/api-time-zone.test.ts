import { TIME_ZONE_HEADER } from "@koklo/kit";
import { describe, expect, it, vi } from "vitest";

/** Every call to the API, as the screen sends it. Installed before the client loads: the link keeps this `fetch`. */
const sent = vi.hoisted(() => {
  const headers: Headers[] = [];
  globalThis.fetch = async (request: RequestInfo | URL) => {
    headers.push(new Headers((request as Request).headers));
    return Response.json({ json: { items: [], unread: 0, hasMore: false } });
  };
  return headers;
});

const { browserTimeZone, client } = await import("../src/lib/api.ts");

describe("the screen's calls (KO-022)", () => {
  it("send the browser's time zone, used by the API until the person confirms hers", async () => {
    await client.notifications.list({ limit: 20 });
    expect(browserTimeZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(sent.at(-1)?.get(TIME_ZONE_HEADER)).toBe(browserTimeZone());
  });
});
