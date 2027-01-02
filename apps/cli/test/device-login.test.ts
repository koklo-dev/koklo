import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DeviceLoginError,
  deviceLogin,
  machineName,
  readStoredToken,
  storeToken,
  tokenFileOf,
} from "../src/device-login.ts";

/** `koklo mcp` connecting itself with the device grant (KO-910), against a scripted authorization server. */
function scripted(answers: Record<string, unknown>[]) {
  const asked: { path: string; fields: Record<string, string> }[] = [];
  const fetcher = (async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = new URL(String(input));
    const fields = Object.fromEntries(new URLSearchParams(String(init?.body ?? "")));
    asked.push({ path: url.pathname, fields });
    if (url.pathname === "/api/oauth/device") {
      return Response.json({
        device_code: "dc",
        user_code: "WDJB-MJHT",
        verification_uri_complete: "https://koklo.example/?w=agents&at=%2Fdevice%2FWDJB-MJHT",
        interval: 5,
      });
    }
    return Response.json(answers.shift() ?? { error: "expired_token" });
  }) as typeof fetch;
  return { asked, fetcher };
}

describe("koklo mcp's device login", () => {
  it("shows the code, polls at the interval asked, slows down when told, and returns the token", async () => {
    const { asked, fetcher } = scripted([
      { error: "authorization_pending" },
      { error: "slow_down" },
      { access_token: "koklo_pat_x", token_type: "Bearer" },
    ]);
    const said: string[] = [];
    const waits: number[] = [];
    const token = await deviceLogin({
      base: new URL("https://koklo.example"),
      say: (line) => said.push(line),
      agentName: "Zed",
      fetch: fetcher,
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    expect(token).toBe("koklo_pat_x");
    expect(said[0]).toContain("code WDJB-MJHT");
    expect(waits).toEqual([5000, 5000, 10000]);
    expect(asked[0]?.fields).toMatchObject({ client_id: "koklo-cli", client_name: "Zed" });
    expect(asked[1]?.fields).toMatchObject({ device_code: "dc", client_id: "koklo-cli" });
  });

  it("says why it got no token", async () => {
    const run = (answer: Record<string, unknown>) =>
      deviceLogin({
        base: new URL("https://koklo.example"),
        say: () => undefined,
        fetch: scripted([answer]).fetcher,
        sleep: async () => undefined,
      });
    await expect(run({ error: "access_denied" })).rejects.toThrow("The person refused.");
    await expect(run({ error: "expired_token" })).rejects.toThrow(/10 minutes/);
    await expect(run({ error: "invalid_grant", error_description: "used" })).rejects.toThrow(
      DeviceLoginError,
    );
  });

  it("keeps the token for its person only, per Koklo", () => {
    const home = mkdtempSync(join(tmpdir(), "koklo-"));
    const file = tokenFileOf(new URL("https://koklo.example:8443"), home);
    expect(file).toBe(join(home, ".config", "koklo", "tokens", "koklo.example_8443"));
    expect(readStoredToken(file)).toBeUndefined();
    storeToken(file, "koklo_pat_y");
    expect(readStoredToken(file)).toBe("koklo_pat_y");
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(machineName("Awas-MacBook-Pro.local")).toBe("Awas MacBook Pro");
    expect(machineName("")).toBe("Computer");
  });
});
