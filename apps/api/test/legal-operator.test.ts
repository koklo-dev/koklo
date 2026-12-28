import type { Database } from "@koklo/db";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import type { ApiDeps } from "../src/deps.ts";

/**
 * The legal pages print who runs this Koklo. The facts are the operator's, set on the server (`KOKLO_OPERATOR`), never
 * in the code: a release does not depend on them, and a public repository holds nobody's address.
 */

const appWith = (operator?: ReturnType<typeof readConfig>["operator"]) =>
  createApp(
    { db: {} as Database } as unknown as ApiDeps,
    {
      authHandler: async () => new Response(null, { status: 204 }),
      authSecret: "unused",
      publicUrl: "http://koklo.test",
      loginMethods: { github: false, magicLink: true },
      ...(operator ? { operator } : {}),
    } as unknown as Parameters<typeof createApp>[1],
  );

describe("the operator of this Koklo", () => {
  it("comes from KOKLO_OPERATOR", () => {
    const config = readConfig({
      DATABASE_URL: "postgres://unused",
      KOKLO_OPERATOR: JSON.stringify({ name: "Jane Doe", hostRegion: "EU" }),
    });
    expect(config.operator.name).toBe("Jane Doe");
    expect(config.operator.hostRegion).toBe("EU");
    expect(config.operator.address).toBeNull();
  });

  it("stops the API on a field name it does not know", () => {
    expect(() =>
      readConfig({ DATABASE_URL: "postgres://unused", KOKLO_OPERATOR: '{"adress":"x"}' }),
    ).toThrow(/KOKLO_OPERATOR/);
  });

  it("is served without a session to the legal pages", async () => {
    const config = readConfig({
      DATABASE_URL: "postgres://unused",
      KOKLO_OPERATOR: JSON.stringify({ name: "Jane Doe" }),
    });
    const response = await appWith(config.operator).request("/api/legal/operator");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ name: "Jane Doe", address: null });
  });

  it("claims nothing when the server sets nothing", async () => {
    const body = (await (await appWith().request("/api/legal/operator")).json()) as Record<
      string,
      unknown
    >;
    expect(Object.values(body).every((value) => value === null)).toBe(true);
  });
});
