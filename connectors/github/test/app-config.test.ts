import { describe, expect, it } from "vitest";
import { githubAppFromEnv } from "../src/index.ts";

// Assembled: a full PEM as a literal would trigger the package's "no PEM pattern" guard.
const PEM = `${["-----BEGIN", "PRIVATE KEY-----"].join(" ")}\nABCDEF\n${["-----END", "PRIVATE KEY-----"].join(" ")}\n`;

describe("githubAppFromEnv", () => {
  it("returns undefined without a variable or with empty values", () => {
    expect(githubAppFromEnv({})).toBeUndefined();
    expect(githubAppFromEnv({ GITHUB_APP_ID: "", GITHUB_APP_PRIVATE_KEY: "" })).toBeUndefined();
  });

  it("decodes the key from base64 or with literal \\n, leaves a PEM intact", () => {
    const base = { GITHUB_APP_ID: "1" };
    const encoded = Buffer.from(PEM).toString("base64");
    for (const value of [encoded, PEM.replaceAll("\n", "\\n"), PEM]) {
      expect(githubAppFromEnv({ ...base, GITHUB_APP_PRIVATE_KEY: value })?.privateKey).toBe(PEM);
    }
  });

  it("keeps a value that is neither PEM nor base64 of PEM as is", () => {
    expect(githubAppFromEnv({ GITHUB_APP_ID: "1", GITHUB_APP_PRIVATE_KEY: "opaque" })).toEqual({
      appId: "1",
      privateKey: "opaque",
    });
  });

  it("adds the client pair when it is complete", () => {
    const app = githubAppFromEnv({
      GITHUB_APP_ID: "1",
      GITHUB_APP_PRIVATE_KEY: PEM,
      GITHUB_APP_CLIENT_ID: "Iv1.x",
      GITHUB_APP_CLIENT_SECRET: "sec",
    });
    expect(app).toMatchObject({ clientId: "Iv1.x", clientSecret: "sec" });
  });

  it.each([
    [{ GITHUB_APP_ID: "1" }, "GITHUB_APP_PRIVATE_KEY"],
    [{ GITHUB_APP_PRIVATE_KEY: PEM }, "GITHUB_APP_ID"],
    [{ GITHUB_APP_CLIENT_ID: "a", GITHUB_APP_CLIENT_SECRET: "b" }, "GITHUB_APP_ID"],
    [
      { GITHUB_APP_ID: "1", GITHUB_APP_PRIVATE_KEY: PEM, GITHUB_APP_CLIENT_SECRET: "b" },
      "GITHUB_APP_CLIENT_ID",
    ],
  ])("partial configuration %#: the error names the missing variable", (env, missing) => {
    expect(() => githubAppFromEnv(env)).toThrow(missing);
  });
});
