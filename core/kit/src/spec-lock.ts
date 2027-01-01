import type { KitDatabase } from "./context.ts";
import { Conflict } from "./errors.ts";

const LOCK_TRIES = 100;
const LOCK_WAIT_MS = 30;

/**
 * The name of a project's spec lock (KO-1302, `ctx.spec.lock`). It kept the name of the Functional spec's lock, whose
 * place it takes: the git import and a conflict's resolution take it under that name too (`lockFunctionalSpec` of
 * `@koklo/sync`), so a write through an operation and a write from git never cross.
 */
export const specLockName = (projectId: string): string => `functional-spec:${projectId}`;

/**
 * Takes the lock called `name` until the operation's transaction ends. These writes are short, so a taken lock is tried
 * again for a few seconds; then `busy`, a message key, is thrown as a `Conflict`.
 */
export async function waitForLock(
  db: Pick<KitDatabase, "tryLock">,
  name: string,
  busy: string,
): Promise<void> {
  for (let tries = 1; !(await db.tryLock(name)); tries += 1) {
    if (tries >= LOCK_TRIES) throw new Conflict({ key: busy });
    await new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_MS));
  }
}

/** The key a taken spec lock says by default: someone else is saving the project's spec. */
export const SPEC_BUSY = "kit.error.specBusy";
