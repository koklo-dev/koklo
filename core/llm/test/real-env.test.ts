import { describe, expect, it } from "vitest";
import { missingRealEnv, REAL_ENV, realConfigOf } from "../scripts/real-env.ts";

describe("test:real (manual mode): environment variables", () => {
  it("refuses to start without configuration", () => {
    expect(missingRealEnv({})).toHaveLength(3);
  });
  it("refuses an unknown provider", () => {
    expect(
      missingRealEnv({ [REAL_ENV.provider]: "autre", [REAL_ENV.key]: "k", [REAL_ENV.model]: "m" }),
    ).toHaveLength(1);
  });
  it("openai_compatible requires the base URL", () => {
    const env = {
      [REAL_ENV.provider]: "openai_compatible",
      [REAL_ENV.key]: "k",
      [REAL_ENV.model]: "m",
    };
    expect(missingRealEnv(env)).toEqual([REAL_ENV.baseUrl]);
    expect(realConfigOf({ ...env, [REAL_ENV.baseUrl]: "https://x.test/v1" }).baseUrl).toBe(
      "https://x.test/v1",
    );
  });
  it("accepts a full configuration, without a base address for the others", () => {
    const env = { [REAL_ENV.provider]: "anthropic", [REAL_ENV.key]: "k", [REAL_ENV.model]: "m" };
    expect(missingRealEnv(env)).toEqual([]);
    expect(realConfigOf(env)).toEqual({ provider: "anthropic", key: "k", model: "m" });
  });
});
