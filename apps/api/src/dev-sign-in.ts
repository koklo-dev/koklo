import { type Database, users } from "@koklo/db";
import { eq } from "drizzle-orm";
import type { Auth } from "./auth.ts";
import { DEMO_PEOPLE_SEED } from "./seed/demo.ts";

/**
 * Development sign-in as a demo person (KO-016): `GET /api/dev/sign-in/awa` signs in as Awa Diallo without any email,
 * through Better Auth's own sign-in link. It only exists when both hold:
 * - the explicit flag `KOKLO_DEV_SIGN_IN=1` (set by `pnpm dev` through `apps/api/dev.env`, never by the image);
 * - `NODE_ENV` is not `production` and `APP_ENV` is `development`.
 * The flag anywhere else stops the API at startup, so a misconfigured server never offers it.
 */
export const DEV_SIGN_IN_FLAG = "KOKLO_DEV_SIGN_IN";

const flagOn = (value: string | undefined) => value === "1" || value === "true";

/** `true`: the route is served. Throws when the flag is set outside development. */
export function devSignInEnabled(env: NodeJS.ProcessEnv): boolean {
  if (!flagOn(env[DEV_SIGN_IN_FLAG])) return false;
  const appEnv = env.APP_ENV ?? "development";
  if (env.NODE_ENV === "production" || appEnv !== "development") {
    throw new Error(
      `${DEV_SIGN_IN_FLAG} is only allowed in development (NODE_ENV=${env.NODE_ENV ?? ""}, APP_ENV=${appEnv}): remove it.`,
    );
  }
  return true;
}

/**
 * Catches the sign-in link Better Auth would send to a demo person, instead of sending it. Only the links asked for
 * through `linkFor` are caught; every other email goes out as usual.
 */
export function createDevLinks() {
  const waiting = new Set<string>();
  const caught = new Map<string, string>();
  return {
    capture(email: string, url: string): boolean {
      if (!waiting.has(email)) return false;
      caught.set(email, url);
      return true;
    },
    async linkFor(email: string, send: () => Promise<unknown>): Promise<string | undefined> {
      waiting.add(email);
      try {
        await send();
        return caught.get(email);
      } finally {
        waiting.delete(email);
        caught.delete(email);
      }
    },
  };
}

export type DevLinks = ReturnType<typeof createDevLinks>;

/** The sign-in link of a seeded demo person (`awa`, `moussa`, `karim`, `lea`, `marie`), or undefined. */
export function devSignIn(auth: Auth, db: Database, links: DevLinks) {
  return async (person: string): Promise<string | undefined> => {
    if (!Object.hasOwn(DEMO_PEOPLE_SEED, person)) return undefined;
    const { email } = DEMO_PEOPLE_SEED[person as keyof typeof DEMO_PEOPLE_SEED];
    const [seeded] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (!seeded) return undefined;
    return links.linkFor(email, () =>
      auth.api.signInMagicLink({ body: { email, callbackURL: "/" }, headers: new Headers() }),
    );
  };
}
