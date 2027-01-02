import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";

/**
 * `koklo mcp` without `KOKLO_TOKEN` (KO-910): the relay connects itself with the device grant (RFC 8628) of Koklo's
 * authorization server. It prints a code and an address on stderr, the person opens it and answers in Koklo's Agents
 * window; the token arrives here, never through anyone's hands, and is kept in the person's configuration folder
 * (readable by her only) for the next start.
 */

/** Koklo's command line, as the authorization server knows it. */
export const CLI_CLIENT_ID = "koklo-cli";

export interface DeviceLoginOptions {
  /** Koklo's address (`https://koklo.example`). */
  readonly base: URL;
  /** Where people read: stderr. */
  readonly say: (line: string) => void;
  /** The agent's name, as the dialog shows it ("Koklo CLI" otherwise). */
  readonly agentName?: string;
  readonly fetch?: typeof fetch;
  readonly sleep?: (ms: number) => Promise<void>;
}

export class DeviceLoginError extends Error {
  override readonly name = "DeviceLoginError";
}

/** `Awas-MacBook-Pro.local` → `Awas MacBook Pro`: how the person recognizes her machine in the dialog. */
export function machineName(host = hostname()): string {
  return (
    host
      .replace(/\.local$/i, "")
      .replace(/[-_]+/g, " ")
      .trim()
      .slice(0, 80) || "Computer"
  );
}

/** Asks for a device code, shows it, and polls until the person answered; the token, or an error saying why. */
export async function deviceLogin(options: DeviceLoginOptions): Promise<string> {
  const call = options.fetch ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const post = async (path: string, fields: Record<string, string>) => {
    const response = await call(new URL(path, options.base), {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    });
    return (await response.json()) as Record<string, unknown>;
  };
  const asked = await post("/api/oauth/device", {
    client_id: CLI_CLIENT_ID,
    machine: machineName(),
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(options.agentName ? { client_name: options.agentName } : {}),
  });
  const deviceCode = String(asked.device_code ?? "");
  if (!deviceCode) throw new DeviceLoginError("Koklo did not give a device code.");
  options.say(
    `To connect this agent, open ${String(asked.verification_uri_complete)} and answer in Koklo (code ${String(asked.user_code)}).`,
  );
  let interval = Number(asked.interval ?? 5) * 1000;
  for (;;) {
    await sleep(interval);
    const answer = await post("/api/oauth/token", {
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: deviceCode,
      client_id: CLI_CLIENT_ID,
    });
    if (typeof answer.access_token === "string") return answer.access_token;
    if (answer.error === "authorization_pending") continue;
    if (answer.error === "slow_down") {
      interval += 5000;
      continue;
    }
    if (answer.error === "access_denied") throw new DeviceLoginError("The person refused.");
    if (answer.error === "expired_token") {
      throw new DeviceLoginError("Nobody answered within 10 minutes: start again.");
    }
    throw new DeviceLoginError(
      `Koklo refused: ${String(answer.error_description ?? answer.error)}`,
    );
  }
}

/** Where the token of one Koklo is kept: `~/.config/koklo/tokens/<host>`. */
export function tokenFileOf(base: URL, home = homedir()): string {
  return join(home, ".config", "koklo", "tokens", base.host.replace(/[^a-zA-Z0-9.-]/g, "_"));
}

export function readStoredToken(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8").trim() || undefined;
  } catch {
    return undefined;
  }
}

export function storeToken(file: string, token: string): void {
  mkdirSync(join(file, ".."), { recursive: true, mode: 0o700 });
  writeFileSync(file, `${token}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
}
