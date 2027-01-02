/**
 * The site check after a go-live deployment (KO-1105): Koklo asks the environment's address every 20 seconds for 2
 * minutes, and the version is live once it answers. Only `https`, never a private address (the check runs on Koklo's
 * server: it must not reach its network), no redirect followed; any answer below 500 says the site is up.
 */

/** 20 seconds between two tries, 6 tries: 2 minutes. */
export const HEALTH_INTERVAL_MS = 20_000;
export const HEALTH_ATTEMPTS = 6;
/** One try waits 10 seconds at most. */
export const HEALTH_TIMEOUT_MS = 10_000;

/** An IPv4 or IPv6 address of a private, loopback, link-local or reserved network. */
export function isPrivateIp(ip: string): boolean {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.replace(/^::ffff:/i, ""));
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    v6 === "::" ||
    v6 === "::1" ||
    /^f[cd]/.test(v6) ||
    /^fe[89ab]/.test(v6) ||
    v6.includes(":") === false
  );
}

/** A name Koklo may ask: a public DNS name, never an IP literal, `localhost` or an internal suffix. */
export function isPublicHost(host: string): boolean {
  const name = host.toLowerCase();
  if (name === "" || name.length > 253) return false;
  if (/^[\d.]+$/.test(name) || name.includes(":") || name.startsWith("[")) return false;
  if (!name.includes(".")) return false;
  return !/(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|test|invalid|example)$/.test(
    name,
  );
}

export interface HealthPorts {
  /** The addresses a name resolves to. */
  resolve(host: string): Promise<readonly string[]>;
  fetch(
    url: string,
    init: { method: string; redirect: "manual"; signal: AbortSignal },
  ): Promise<{ status: number }>;
}

/**
 * Whether the site at `address` (`reserver.salon-lumiere.fr`, a path allowed) answers once: `https` only, a public name
 * resolving to public addresses only, no redirect followed, an answer below 500.
 */
export async function checkAddress(address: string, ports: HealthPorts): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(`https://${address.replace(/^https?:\/\//i, "")}`);
  } catch {
    return false;
  }
  if (url.username || url.password || url.port || !isPublicHost(url.hostname)) return false;
  const ips = await ports.resolve(url.hostname).catch(() => [] as string[]);
  if (ips.length === 0 || ips.some(isPrivateIp)) return false;
  const signal = AbortSignal.timeout(HEALTH_TIMEOUT_MS);
  const answer = await ports
    .fetch(url.toString(), { method: "GET", redirect: "manual", signal })
    .catch(() => null);
  return answer !== null && answer.status > 0 && answer.status < 500;
}
