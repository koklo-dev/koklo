import {
  currentVersionOf,
  formatVersion,
  isSigned,
  PLANNABLE_KINDS,
  type VersionState,
} from "@koklo/contract";
import {
  type Executor,
  specEntities,
  users,
  versionDeliverables,
  versionSubmissions,
} from "@koklo/db";
import {
  type Actor,
  Conflict,
  Forbidden,
  Invalid,
  type KitSpecChange,
  type KitSpecEvolution,
  type KitSpecFile,
  type KitSpecItem,
  type KitSpecSnapshotItem,
  type KitSpecVersion,
  NotFound,
} from "@koklo/kit";
import { findSecretPaths } from "@koklo/schema";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { CodecRegistry } from "./codecs.ts";
import {
  EntityExistsError,
  EntityNotFoundError,
  InvalidEntityError,
  VersionConflictError,
} from "./errors.ts";
import { readEvolutions, writeEvolution } from "./evolutions.ts";
import { readSnapshot } from "./snapshot.ts";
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
            changedAt: versionDeliverables.changedAt,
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
    signature: row.validatedAt
      ? { at: row.validatedAt.toISOString(), by: row.validatedBy ?? null }
      : null,
    state: row.state as VersionState,
    submitted: submitted.get(row.id) ?? null,
    deliverables: Object.fromEntries(
      settled.flatMap((item) =>
        item.versionId === row.id && item.state !== "open" ? [[item.deliverable, item.state]] : [],
      ),
    ),
    deliverablesAt: Object.fromEntries(
      settled.flatMap((item) =>
        item.versionId === row.id && item.state !== "open"
          ? [[item.deliverable, item.changedAt.toISOString()]]
          : [],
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

/** `ctx.spec.evolutions`: the live evolutions of one kind's elements (KO-604), by key then version. */
export async function readSpecEvolutions(
  executor: Executor,
  projectId: string,
  kind: string,
): Promise<KitSpecEvolution[]> {
  if (!PLANNABLE_KINDS.includes(kind)) return [];
  return (await readEvolutions(executor, projectId, kind)).map((item) => ({
    key: item.key,
    version: item.number,
    data: item.data,
    revision: item.revision,
    baseVersion: item.baseEntityVersion,
    updatedAt: item.updatedAt.toISOString(),
  }));
}

/** `ctx.spec.snapshot`: one kind's elements of a signed version, as the client signed them (KO-605), by key. */
export async function readSpecSnapshot(
  executor: Executor,
  projectId: string,
  kind: string,
  number: string,
): Promise<KitSpecSnapshotItem[]> {
  if (!PLANNABLE_KINDS.includes(kind)) return [];
  const version = (await readVersions(executor, projectId)).find(
    (row) => formatVersion(row) === number.replace(/^v/, ""),
  );
  if (!version || !isSigned(version.state as VersionState)) return [];
  return (await readSnapshot(executor, projectId, version.id, kind)).map((item) => ({
    key: item.key,
    data: item.data,
    fingerprint: item.fingerprint,
  }));
}

/**
 * `ctx.spec.file` (KO-1301): the file the next commit writes for one element, exactly as the sync emits it (the codec's
 * output, with its `planned_for` when the kind is plannable and the project has versions), at the path it will have.
 * Null for an element that does not exist or was deleted. What the YAML view of a deliverable shows.
 */
export async function readSpecFile(
  executor: Executor,
  codecs: CodecRegistry,
  projectId: string,
  kind: string,
  key: string,
): Promise<KitSpecFile | null> {
  if (!codecs.has(kind)) return null;
  const codec = codecs.get(kind);
  const [entity] = await executor
    .select({
      path: specEntities.path,
      data: specEntities.data,
      plannedVersionId: specEntities.plannedVersionId,
    })
    .from(specEntities)
    .where(
      and(
        eq(specEntities.projectId, projectId),
        eq(specEntities.kind, kind),
        eq(specEntities.key, key),
        isNull(specEntities.deletedAt),
      ),
    );
  if (!entity) return null;
  const versions = codec.plannable ? await readVersions(executor, projectId) : [];
  const plannedFor =
    versions.length > 0 ? plannedForOf(versions, entity.plannedVersionId) : undefined;
  return {
    path: codec.relocate?.(entity.data, entity.path) ?? entity.path,
    content: codec.emit(entity.data, plannedFor),
  };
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

/** The id of one of the project's versions, by its number. */
async function versionIdOf(executor: Executor, projectId: string, number: string): Promise<string> {
  const id = idOfPlanned(await readVersions(executor, projectId), number);
  if (id === undefined || id === null) {
    throw new Invalid({
      key: "kit.error.invalidEntity",
      params: { reason: `The project has no version ${number}.` },
    });
  }
  return id;
}

/**
 * The spec never holds a secret, only a variable's name (TK-115, KO-1308): a change whose data carries a secret value
 * (a live payment key, a password in a connection address, a private key) is refused before anything is written, on
 * every door and for every module, with the pointers of the fields that hold it and never the value.
 */
function refuseSecretValues(change: KitSpecChange): void {
  if (change.op === "delete") return;
  const paths = findSecretPaths(change.data);
  if (paths.length === 0) return;
  throw new Invalid({
    key: "kit.error.secretValue",
    params: { fields: paths.map((path) => `data${path.replaceAll("/", ".")}`).join(",") },
    message: `A secret value cannot enter the spec (${paths.join(", ")}): keep only the variable's name`,
  });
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
  refuseSecretValues(change);
  const [person] = await executor
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, scope.actor.userId));
  if (!person) throw new NotFound({ message: `Person ${scope.actor.userId} does not exist` });
  const evolution = change.op === "create" ? undefined : change.evolution;
  const planned = evolution === undefined ? await planning(executor, projectId, change) : {};
  const {
    plannedFor: _,
    evolution: __,
    ...rest
  } = change as KitSpecChange & { plannedFor?: string | null; evolution?: string };
  try {
    const result =
      evolution === undefined
        ? await writeEntity(executor, writes.codecs, {
            ...rest,
            ...planned,
            projectId,
            author: person,
          } as WriteInput)
        : await writeEvolution(executor, writes.codecs, {
            projectId,
            kind: change.kind,
            key: (change as { key: string }).key,
            versionId: await versionIdOf(executor, projectId, evolution),
            author: person,
            baseVersion: (change as { baseVersion: number }).baseVersion,
            ...(change.op === "update"
              ? { op: "upsert" as const, data: change.data }
              : { op: "delete" as const }),
          });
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
      // Two people started the same evolution at the same moment: the other one won.
      if (evolution !== undefined) {
        throw new Conflict({ key: "kit.error.editedMeanwhile", params: { version: 1 } });
      }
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
