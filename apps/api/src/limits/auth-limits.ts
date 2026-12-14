import { resolveLocale, type Translator } from "@koklo/kit";
import { requestPreferencesOf } from "../preferences.ts";
import type { RateLimitRule } from "./config.ts";
import type { RateLimitStore } from "./rate-limit-store.ts";

/**
 * Better Auth routes that send an email, check an email code or touch an invitation (KO-026): guessed or flooded, they
 * spam inboxes or probe accounts, so they get a much lower limit than operations. Paths are under `/api/auth`.
 */
const GUARDED: readonly (readonly [RegExp, string])[] = [
  [/^\/sign-in\//, "sign-in"],
  [/^\/magic-link\//, "email-code"],
  [
    /^\/organization\/(invite-member|accept-invitation|reject-invitation|get-invitation)$/,
    "invitation",
  ],
];

const AUTH_PREFIX = "/api/auth";

/** Which guarded group a path belongs to, if any. */
export function authRouteGroupOf(pathname: string): string | undefined {
  if (!pathname.startsWith(`${AUTH_PREFIX}/`)) return undefined;
  const route = pathname.slice(AUTH_PREFIX.length);
  return GUARDED.find(([pattern]) => pattern.test(route))?.[1];
}

/**
 * The client's address as the reverse proxy saw it: the last `X-Forwarded-For` entry (the bundled Caddy sets it and
 * a proxy appends to it, so a client cannot pick it), else the socket's.
 */
export function clientAddressOf(request: Request, socketAddress: string | undefined): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return forwarded || socketAddress || "unknown";
}

/** HTTP 429 with `Retry-After`, in the shape Better Auth's client reads (`code`, `message`), translated. */
function tooManyRequests(request: Request, translator: Translator, seconds: number): Response {
  const locale = resolveLocale([requestPreferencesOf(request).locale]);
  const key = "kit.error.rateLimited";
  const params = { seconds };
  return Response.json(
    { code: "RATE_LIMITED", message: translator.forLocale(locale)(key, params), key, params },
    { status: 429, headers: { "retry-after": String(seconds) } },
  );
}

/** Wraps Better Auth's handler with the stricter limit of sign-in, email code and invitation routes. */
export function limitedAuthHandler(
  handler: (request: Request) => Promise<Response>,
  options: {
    readonly store: RateLimitStore;
    readonly rule: RateLimitRule;
    readonly translator: Translator;
  },
): (request: Request, socketAddress?: string) => Promise<Response> {
  return async (request, socketAddress) => {
    const group = authRouteGroupOf(new URL(request.url).pathname);
    if (group) {
      const address = clientAddressOf(request, socketAddress);
      const hit = await options.store.hit(`auth:${group}:${address}`, options.rule);
      if (!hit.allowed) return tooManyRequests(request, options.translator, hit.retryAfterSeconds);
    }
    return handler(request);
  };
}
