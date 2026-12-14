import { REQUEST_ID_HEADER } from "@koklo/kit";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { currentRequestId, logContext } from "../src/logger.ts";
import { requestIds } from "../src/request-id.ts";

function app() {
  const served = new Hono();
  served.use(requestIds());
  served.get("/seen", (c) => c.json({ id: currentRequestId(), log: logContext() }));
  served.get("/fetched", () => Response.redirect("http://koklo.test/elsewhere", 302));
  served.get("/broken", () => {
    throw new Error("boom");
  });
  return served;
}

describe("correlation ids (KO-028)", () => {
  it("keeps the screen's id, logs it with each line and echoes it", async () => {
    const id = "7f3a21c9e0b14d2f8a6c3b5d7e9f1a2b";
    const response = await app().request("/seen", { headers: { [REQUEST_ID_HEADER]: id } });
    expect(response.headers.get(REQUEST_ID_HEADER)).toBe(id);
    expect(await response.json()).toEqual({ id, log: { request_id: id } });
    expect(currentRequestId()).toBeUndefined();
  });

  it("gives a new id to a request without one, or with one that is not an id", async () => {
    for (const headers of [{}, { [REQUEST_ID_HEADER]: "not-an-id; drop table" }]) {
      const response = await app().request("/seen", { headers });
      const echoed = response.headers.get(REQUEST_ID_HEADER);
      expect(echoed).toMatch(/^[0-9a-f]{32}$/);
      expect(((await response.json()) as { id: string }).id).toBe(echoed);
    }
  });

  it("echoes it on frozen and failed responses too", async () => {
    const redirect = await app().request("/fetched");
    expect(redirect.status).toBe(302);
    expect(redirect.headers.get(REQUEST_ID_HEADER)).toMatch(/^[0-9a-f]{32}$/);
    const broken = await app().request("/broken");
    expect(broken.status).toBe(500);
    expect(broken.headers.get(REQUEST_ID_HEADER)).toMatch(/^[0-9a-f]{32}$/);
  });
});
