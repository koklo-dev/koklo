import { type Executor, users } from "@koklo/db";
import { Conflict, Forbidden, Invalid, type KitSpecChange, NotFound } from "@koklo/kit";
import {
  type CodecRegistry,
  EntityExistsError,
  EntityNotFoundError,
  InvalidEntityError,
  readEntities,
  VersionConflictError,
  type WriteInput,
  writeEntity,
} from "@koklo/sync";
import { eq } from "drizzle-orm";
import type { CallScope } from "./context.ts";

/** What `ctx.spec.write` needs besides the operation's executor: the codecs, and the way to ask for a git sync. */
export interface SpecWrites {
  readonly codecs: CodecRegistry;
  /** Asks the worker to synchronize the project; the invoker calls it after the operation committed. */
  readonly requestSync: (projectId: string) => Promise<unknown>;
}

/** Postgres' unique violation, as the driver raises it or as Drizzle wraps it. */
function isUniqueViolation(error: unknown): boolean {
  const code = (value: unknown) =>
    typeof value === "object" && value !== null ? (value as { code?: unknown }).code : undefined;
  return code(error) === "23505" || code((error as { cause?: unknown } | null)?.cause) === "23505";
}

/**
 * `ctx.spec.write` (ADR 0001): `writeEntity` on the operation's own executor, so the element, its change log and the
 * operation's activity entry commit together; the git sync is only requested. No GitHub call in the request.
 */
export async function writeSpec(
  executor: Executor,
  writes: SpecWrites,
  scope: CallScope,
  projectId: string,
  change: KitSpecChange,
): Promise<{ key: string; version: number }> {
  if (!writes.codecs.has(change.kind)) {
    throw new Invalid({ key: "kit.error.unknownKind", params: { kind: change.kind } });
  }
  if (scope.actor.kind === "system") throw new Forbidden({ key: "kit.error.personOnly" });
  const [person] = await executor
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, scope.actor.userId));
  if (!person) throw new NotFound({ message: `Person ${scope.actor.userId} does not exist` });
  try {
    const result = await writeEntity(executor, writes.codecs, {
      ...change,
      projectId,
      author: person,
    } as WriteInput);
    // Only noted here: the invoker asks for the sync once the operation's transaction has committed.
    await writes.requestSync(projectId);
    return { key: result.key, version: result.version };
  } catch (error) {
    if (error instanceof VersionConflictError) {
      throw new Conflict({
        key: "kit.error.editedMeanwhile",
        params: { version: error.current.version },
      });
    }
    if (error instanceof EntityNotFoundError) throw new NotFound();
    if (error instanceof EntityExistsError) throw new Conflict({ key: "kit.error.alreadyExists" });
    if (isUniqueViolation(error)) {
      // Two people created the element at the same moment: the other one won, so this is an edit meanwhile.
      const key = change.op === "create" ? String(change.data.id) : change.key;
      const theirs = (await readEntities(executor, projectId, change.kind)).find(
        (item) => item.key === key,
      );
      throw new Conflict({
        key: "kit.error.editedMeanwhile",
        params: { version: theirs?.version ?? 1 },
      });
    }
    if (error instanceof InvalidEntityError) {
      throw new Invalid({ key: "kit.error.invalidEntity", params: { reason: error.message } });
    }
    throw error;
  }
}
