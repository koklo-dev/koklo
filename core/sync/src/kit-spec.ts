import {
  currentVersionOf,
  formatVersion,
  isSigned,
  PLANNABLE_KINDS,
  type VersionState,
} from "@koklo/contract";
import { type Executor, users, versionDeliverables, versionSubmissions } from "@koklo/db";
import {
  type Actor,
  Conflict,
  Forbidden,
  Invalid,
  type KitSpecChange,
  type KitSpecItem,
  type KitSpecVersion,
  NotFound,
} from "@koklo/kit";
import { asc, eq, inArray } from "drizzle-orm";
import type { CodecRegistry } from "./codecs.ts";
import {
  EntityExistsError,
  EntityNotFoundError,
  InvalidEntityError,
  VersionConflictError,
} from "./errors.ts";
import { followedVersionOf, idOfPlanned, plannedForOf, readVersions } from "./versions.ts";
import { readEntities, type WriteInput, writeEntity } from "./write.ts";

/**
 * The platform's side of `ctx.spec` (KO-401, KO-403): the API's operations and the worker's runs (KO-405) read and
 * write the spec through these, so both obey the same checks.
 */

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

/** `ctx.spec.versions()`. */
export async function readSpecVersions(
  executor: Executor,
  projectId: string,
  /** The person the call is for: the version her desktop follows is marked (KO-603); none for a system call. */
  userId: string | null = null,
): Promise<KitSpecVersion[]> {
  const versions = await readVersions(executor, projectId);
  const followed = await followedVersionOf(executor, userId, projectId, versions);
  const current = currentVersionOf(
    versions.map((row) => ({ ...row, state: row.state as VersionState })),
  );
  const settled =
    versions.length === 0
      ? []
      : await executor
          .select({
            versionId: versionDeliverables.versionId,
            deliverable: versionDeliverables.deliverable,
            state: versionDeliverables.state,
          })
          .from(versionDeliverables)
          .where(
            inArray(
              versionDeliverables.versionId,
              versions.map((row) => row.id),
            ),
          );
  // The latest submission of each version is the one in force (KO-506): oldest first, so the last one read wins.
  const submissions =
    versions.length === 0
      ? []
      : await executor
          .select({
            versionId: versionSubmissions.versionId,
            at: versionSubmissions.submittedAt,
            by: versionSubmissions.submittedBy,
          })
          .from(versionSubmissions)
          .where(
            inArray(
              versionSubmissions.versionId,
              versions.map((row) => row.id),
            ),
          )
          .orderBy(asc(versionSubmissions.submittedAt));
  const submitted = new Map(
    submissions.map((item) => [item.versionId, { at: item.at.toISOString(), by: item.by }]),
  );
  return versions.map((row) => ({
    number: formatVersion(row),
    current: row.id === current?.id,
    followed: row.id === followed?.id,
    signed: isSigned(row.state as VersionState),
    state: row.state as VersionState,
    submitted: submitted.get(row.id) ?? null,
    deliverables: Object.fromEntries(
      settled.flatMap((item) =>
        item.versionId === row.id && item.state !== "open" ? [[item.deliverable, item.state]] : [],
      ),
    ),
  }));
}

/** `ctx.spec.list`: the live elements, with the number of the version each is planned for. */
export async function readSpec(
  executor: Executor,
  projectId: string,
  kind: string,
): Promise<KitSpecItem[]> {
  const rows = await readEntities(executor, projectId, kind);
  const versions = PLANNABLE_KINDS.includes(kind) ? await readVersions(executor, projectId) : [];
  return rows.map(({ plannedVersionId, ...item }) =>
    PLANNABLE_KINDS.includes(kind)
      ? { ...item, plannedFor: plannedForOf(versions, plannedVersionId) }
      : item,
  );
}

/** The number a module plans an element for, as the id `writeEntity` takes; left out, nothing moves. */
async function planning(
  executor: Executor,
  projectId: string,
  change: KitSpecChange,
): Promise<{ plannedVersionId?: string | null }> {
  if (change.op === "delete" || change.plannedFor === undefined) return {};
  const id = idOfPlanned(await readVersions(executor, projectId), change.plannedFor);
  if (id === undefined) {
    throw new Invalid({
      key: "kit.error.invalidEntity",
      params: { reason: `The project has no version ${change.plannedFor}.` },
    });
  }
  return { plannedVersionId: id };
}

/**
 * `ctx.spec.write` (ADR 0001): `writeEntity` on the operation's own executor, so the element, its change log and the
 * operation's activity entry commit together; the git sync is only requested. No GitHub call in the request.
 */
export async function writeSpec(
  executor: Executor,
  writes: SpecWrites,
  scope: { readonly actor: Actor },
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
  const planned = await planning(executor, projectId, change);
  const { plannedFor: _, ...rest } = change as KitSpecChange & { plannedFor?: string | null };
  try {
    const result = await writeEntity(executor, writes.codecs, {
      ...rest,
      ...planned,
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
