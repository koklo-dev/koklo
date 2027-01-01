import { compareVersions, formatVersion, isSigned, type VersionState } from "@koklo/contract";
import {
  type Database,
  type Executor,
  type InflightCommit,
  projectSync,
  projects,
  projectVersions,
  specChanges,
  specEntities,
  specEvolutions,
  syncConflicts,
  versionEntities,
} from "@koklo/db";
import {
  and,
  asc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { blobSha } from "./blob.ts";
import { type CodecRegistry, type EntityData, VERSIONS_KIND } from "./codecs.ts";
import { SPEC_MANIFEST } from "./creation.ts";
import { markPending, publish, readSyncStatus } from "./events.ts";
import { evolutionPathOf, parseEvolutionPath } from "./evolutions.ts";
import { HeadMovedError, PermanentGitError, type SpecGit, TransientGitError } from "./git-port.ts";
import {
  groupVersionIds,
  lockedAmong,
  lockedFunctionalVersions,
  lockFunctionalSpec,
} from "./locks.ts";
import { merge3, sameJson } from "./merge.ts";
import { changesOfCommit, commitMessage } from "./message.ts";
import {
  firstVersionOf,
  idOfPlanned,
  planExplicitly,
  plannedForOf,
  plannedText,
  readVersions,
  type VersionRow,
  writeVersionsFile,
} from "./versions.ts";
import type { Author } from "./write.ts";

export type SyncDeps = {
  readonly db: Database;
  readonly codecs: CodecRegistry;
  readonly git: SpecGit;
  readonly now?: () => Date;
  /**
   * Framing is previewed on this instance: the repository is written in format 3 (`planned_for`, `versions.yaml`,
   * `spec_version: 3`). Off (the default), what is committed is what v0.1.0 commits.
   */
  readonly versioned?: boolean;
  /**
   * The modules on for this instance (KO-1301): a kind a module declares (`Codec.module`) is read from and written to
   * git only while its module is listed, and the first commit that holds one of its changes moves the manifest to the
   * kind's format (`design` 4, the mockups 5, `data`, `technical` and `architecture` 6).
   */
  readonly modules?: readonly string[];
  /** Same as listing `functional` in `modules`: its files (`functional/…`) are read from git. */
  readonly functional?: boolean;
  /** Same as listing `design` in `modules` (KO-701). */
  readonly design?: boolean;
};

/** The modules on for this instance: `modules`, and the older flags `functional` and `design`. */
const modulesOn = (deps: SyncDeps): ReadonlySet<string> =>
  new Set([
    ...(deps.modules ?? []),
    ...(deps.functional ? ["functional"] : []),
    ...(deps.design ? ["design"] : []),
  ]);

/** The Functional spec's files are read: `functional` is on. */
const functionalOn = (deps: SyncDeps) => modulesOn(deps).has("functional");

/** A kind of the Functional spec (what a freeze guards, KO-407). */
const isFunctional = (codec: { readonly module?: string } | undefined) =>
  codec?.module === "functional";

export type SyncOutcome =
  | { readonly kind: "idle" }
  | {
      readonly kind: "committed";
      readonly sha: string;
      readonly changes: number;
      readonly files: number;
      readonly more: boolean;
    }
  | { readonly kind: "retry"; readonly delayMs: number; readonly error: string }
  | { readonly kind: "blocked"; readonly error: string };

/** Delays between two attempts after a transient failure: from 5 s to 5 minutes. */
export const RETRY_DELAYS_MS = [5_000, 15_000, 60_000, 180_000, 300_000] as const;
/** Beyond this, a group is cut: the rest goes in the next commit. */
export const MAX_CHANGES_PER_COMMIT = 2_000;
const MAX_HEAD_MOVES = 3;

type Project = typeof projects.$inferSelect;

/** Who signs what Koklo writes by itself. */
const KOKLO: Author = { id: "koklo", name: "Koklo", email: "noreply@koklo.invalid" };

const gitPath = (project: Project, path: string) =>
  project.specPath ? `${project.specPath}/${path}` : path;

function specRelative(project: Project, path: string): string | undefined {
  if (!project.specPath) return path;
  return path.startsWith(`${project.specPath}/`)
    ? path.slice(project.specPath.length + 1)
    : undefined;
}

/**
 * Synchronizes a project with its branch: imports what was pushed outside Koklo, then writes ONE commit with all
 * the pending changes. A single run at a time per project (unique queue key). Nothing is ever
 * undone in the database: on failure, the changes stay visible and pending.
 */
export async function syncProject(deps: SyncDeps, projectId: string): Promise<SyncOutcome> {
  const { db } = deps;
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) return { kind: "idle" };
  try {
    for (let moves = 0; moves <= MAX_HEAD_MOVES; moves++) {
      const state = await readState(db, projectId);
      const head = await deps.git.head();
      if (head.sha !== state.committedSha) {
        await reconcileHead(deps, project, state, head);
        continue;
      }
      const manifest = await upgradeFormats(
        deps,
        project,
        head.sha,
        await upgradeToFormat3(deps, project, head.sha),
      );
      const plan = await planCommit(deps, project);
      if (plan === undefined) {
        await settle(deps, projectId);
        return { kind: "idle" };
      }
      if (plan.files.length === 0 && manifest === undefined) {
        await finalizeCommit(deps, projectId, plan.inflight(head.sha), head.sha);
        return {
          kind: "committed",
          sha: head.sha,
          changes: plan.changes.length,
          files: 0,
          more: plan.more,
        };
      }
      const inflight = plan.inflight(head.sha);
      await db
        .update(projectSync)
        .set({ status: "syncing", inflight, updatedAt: now(deps) })
        .where(eq(projectSync.projectId, projectId));
      let sha: string;
      try {
        sha = await deps.git.commit({
          expectedHeadSha: head.sha,
          message: commitMessage(projectId, plan.changes),
          files: [...(manifest === undefined ? [] : [manifest]), ...plan.files].map((file) => ({
            path: gitPath(project, file.path),
            content: file.content,
          })),
        });
      } catch (error) {
        if (!(error instanceof HeadMovedError)) throw error;
        await db
          .update(projectSync)
          .set({ inflight: null })
          .where(eq(projectSync.projectId, projectId));
        continue;
      }
      await finalizeCommit(deps, projectId, inflight, sha);
      return {
        kind: "committed",
        sha,
        changes: plan.changes.length,
        files: plan.files.length + (manifest === undefined ? 0 : 1),
        more: plan.more,
      };
    }
    return await failTransient(deps, projectId, "La branche bouge sans cesse, nouvel essai.");
  } catch (error) {
    if (error instanceof PermanentGitError) {
      await db
        .update(projectSync)
        .set({ status: "blocked", lastError: error.message, retryAt: null, updatedAt: now(deps) })
        .where(eq(projectSync.projectId, projectId));
      await publish(db, await readSyncStatus(db, projectId));
      return { kind: "blocked", error: error.message };
    }
    const message =
      error instanceof TransientGitError ? error.message : `Erreur inattendue : ${String(error)}`;
    return await failTransient(deps, projectId, message);
  }
}

const now = (deps: SyncDeps) => deps.now?.() ?? new Date();

type State = { committedSha: string | null; inflight: InflightCommit | null; attempts: number };

async function readState(db: Executor, projectId: string): Promise<State> {
  await db.insert(projectSync).values({ projectId }).onConflictDoNothing();
  const [row] = await db.select().from(projectSync).where(eq(projectSync.projectId, projectId));
  return {
    committedSha: row?.committedSha ?? null,
    inflight: row?.inflight ?? null,
    attempts: row?.attempts ?? 0,
  };
}

async function failTransient(
  deps: SyncDeps,
  projectId: string,
  message: string,
): Promise<SyncOutcome> {
  const state = await readState(deps.db, projectId);
  const attempts = state.attempts + 1;
  const delayMs = RETRY_DELAYS_MS[Math.min(attempts, RETRY_DELAYS_MS.length) - 1] ?? 300_000;
  await deps.db
    .update(projectSync)
    .set({
      status: "retrying",
      attempts,
      lastError: message,
      retryAt: new Date(now(deps).getTime() + delayMs),
      updatedAt: now(deps),
    })
    .where(eq(projectSync.projectId, projectId));
  await publish(deps.db, await readSyncStatus(deps.db, projectId));
  return { kind: "retry", delayMs, error: message };
}

/** Nothing left to write: the state is "up to date" again (or stays "pending" if a conflict blocks changes). */
async function settle(deps: SyncDeps, projectId: string): Promise<void> {
  await deps.db
    .update(projectSync)
    .set({ status: "idle", attempts: 0, lastError: null, retryAt: null, updatedAt: now(deps) })
    .where(eq(projectSync.projectId, projectId));
  await publish(deps.db, await readSyncStatus(deps.db, projectId));
}

const FORMAT_2 = /^spec_version:[ \t]*2(?=[ \t]*(?:#.*)?\r?$)/m;

/**
 * The move of a repository to format 3 (ADR 0003), with the first commit after framing was turned on: `versions.yaml`
 * is queued as a spec change if Koklo does not hold it yet, and the manifest of a format 2 repository is returned
 * rewritten, to go in the same commit. Once `versions.yaml` is committed there is nothing left to look at. A format 1
 * manifest is left alone: moving it takes a migration of its files.
 */
async function upgradeToFormat3(
  deps: SyncDeps,
  project: Project,
  headSha: string,
): Promise<{ readonly path: string; readonly content: string } | undefined> {
  if (!deps.versioned) return undefined;
  const [pending] = await deps.db
    .select({ id: specChanges.id })
    .from(specChanges)
    .where(and(eq(specChanges.projectId, project.id), eq(specChanges.sync, "pending")))
    .limit(1);
  if (!pending) return undefined;
  const [held] = await deps.db
    .select({ sha: specEntities.committedBlobSha })
    .from(specEntities)
    .where(and(eq(specEntities.projectId, project.id), eq(specEntities.kind, VERSIONS_KIND)));
  if (held && held.sha !== null) return undefined;

  const path = gitPath(project, SPEC_MANIFEST);
  const listing = await deps.git.listFiles(headSha);
  if (!listing.some((file) => file.path === path)) return undefined;
  const manifest = await deps.git.readFile(headSha, path);
  const upgraded = FORMAT_2.test(manifest)
    ? manifest.replace(FORMAT_2, "spec_version: 3")
    : undefined;
  if (upgraded === undefined && !/^spec_version:[ \t]*3\b/m.test(manifest)) return undefined;

  if (!held) {
    await deps.db.transaction(async (tx) => {
      await tx.select().from(projects).where(eq(projects.id, project.id)).for("update");
      await writeVersionsFile(tx, deps.codecs, project.id, KOKLO);
    });
  }
  return upgraded === undefined ? undefined : { path: SPEC_MANIFEST, content: upgraded };
}

/** `spec_version: <n>` alone on its line (a comment may follow). */
const formatLine = (format: number) =>
  new RegExp(`^spec_version:[ \\t]*${format}(?=[ \\t]*(?:#.*)?\\r?$)`, "m");

/**
 * Moves the manifest from format `from` to `to` with the first commit that holds a pending change of one of `kinds`:
 * the manifest the earlier moves rewrote in the same commit (`upgraded`), else the one at the head, is returned with
 * `spec_version: <to>` when it says `from`. Any other manifest is left to the other moves.
 */
async function upgradeFormat(
  deps: SyncDeps,
  project: Project,
  headSha: string,
  upgraded: { readonly path: string; readonly content: string } | undefined,
  move: { readonly kinds: readonly string[]; readonly from: number; readonly to: number },
): Promise<{ readonly path: string; readonly content: string } | undefined> {
  if (move.kinds.length === 0) return upgraded;
  const [pending] = await deps.db
    .select({ id: specChanges.id })
    .from(specChanges)
    .where(
      and(
        eq(specChanges.projectId, project.id),
        eq(specChanges.sync, "pending"),
        inArray(specChanges.kind, [...move.kinds]),
      ),
    )
    .limit(1);
  if (!pending) return upgraded;
  let content = upgraded?.content;
  if (content === undefined) {
    const path = gitPath(project, SPEC_MANIFEST);
    const listing = await deps.git.listFiles(headSha);
    if (!listing.some((file) => file.path === path)) return undefined;
    content = await deps.git.readFile(headSha, path);
  }
  const line = formatLine(move.from);
  if (!line.test(content)) return upgraded;
  return { path: SPEC_MANIFEST, content: content.replace(line, `spec_version: ${move.to}`) };
}

/**
 * The moves of the manifest past format 3 (KO-701, KO-802, KO-1301), one after the other in the same commit: each move
 * of `formatMoves` whose kinds have a pending change, among the modules on, rewrites the manifest (the one the earlier
 * moves rewrote, else the head's) when it says the format just below. Format 4 is format 3 plus the Design's files, 5
 * plus the mockups', 6 plus the deliverables' (Data, Technical, Architecture): nothing else moves, the legacy files move
 * as they are read (`migrateIncoming`). Only while framing is previewed; a format 1 or 2 manifest is left to the earlier
 * moves.
 */
async function upgradeFormats(
  deps: SyncDeps,
  project: Project,
  headSha: string,
  upgraded: { readonly path: string; readonly content: string } | undefined,
): Promise<{ readonly path: string; readonly content: string } | undefined> {
  if (!deps.versioned) return upgraded;
  const held = new Set(heldKinds(deps));
  let manifest = upgraded;
  for (const move of deps.codecs.formatMoves()) {
    const kinds = move.kinds.filter((kind) => !held.has(kind));
    manifest = await upgradeFormat(deps, project, headSha, manifest, { ...move, kinds });
  }
  return manifest;
}

type PlannedFile = {
  readonly entityId: string;
  readonly path: string;
  readonly content: string | null;
  readonly blobSha: string | null;
  readonly data: EntityData | null;
  readonly plannedFor?: string | null;
  /** The removal of a moved element's old file: git only, the element's row is not touched by it. */
  readonly movedAway?: boolean;
  /** The element's path once this commit is made. */
  readonly movedTo?: string;
  /** The file is this evolution's (KO-604): its row records the commit, not the element's. */
  readonly evolutionId?: string;
};

/** The kinds this instance leaves alone: those of the modules that are off (`functional`, `design`, `data`…). */
const heldKinds = (deps: SyncDeps) => {
  const on = modulesOn(deps);
  return deps.codecs
    .modules()
    .filter((module) => !on.has(module))
    .flatMap((module) => deps.codecs.kindsOf(module));
};

/** A file this instance neither reads nor writes: one of a module that is off. */
const heldOff = (deps: SyncDeps, codec: { readonly module?: string } | undefined) =>
  codec?.module !== undefined && !modulesOn(deps).has(codec.module);

/**
 * Reads, in one snapshot, the pending changes and the current state of the touched items: the commit carries
 * the present state of each item, and all the changes up to the last one read become `committed` together.
 */
async function planCommit(deps: SyncDeps, project: Project) {
  return deps.db.transaction(
    async (tx) => {
      const changes = await tx
        .select()
        .from(specChanges)
        .where(
          and(
            eq(specChanges.projectId, project.id),
            eq(specChanges.sync, "pending"),
            // While `functional` is off, its changes are not read: they stay pending and its files are not written.
            notInArray(specChanges.kind, heldKinds(deps)),
          ),
        )
        .orderBy(asc(specChanges.id))
        .limit(MAX_CHANGES_PER_COMMIT + 1);
      if (changes.length === 0) return undefined;
      let more = changes.length > MAX_CHANGES_PER_COMMIT;
      let taken = more ? changes.slice(0, MAX_CHANGES_PER_COMMIT) : changes;
      // A signature cuts the commit (KO-606): the one that holds its `content.yaml` stops there, before the next
      // version's changes folded into the working copy, so that the tag goes on a tree that holds what was signed.
      const first = taken[0]?.id ?? 0;
      const last = taken.at(-1)?.id ?? 0;
      const [cut] = await tx
        .select({ id: projectVersions.tagChangeId, versionId: projectVersions.id })
        .from(projectVersions)
        .where(
          and(
            eq(projectVersions.projectId, project.id),
            gte(projectVersions.tagChangeId, first),
            lt(projectVersions.tagChangeId, last),
          ),
        )
        .orderBy(asc(projectVersions.tagChangeId))
        .limit(1);
      // What the cut commit writes of an element changed again after the signature: what was signed (its copy) for an
      // element of the version, its planned changes left as they were committed; the next commit takes the rest.
      const atCut = new Map<string, EntityData>();
      const later = new Set<string>();
      if (cut?.id != null) {
        const until = cut.id;
        taken = taken.filter((change) => change.id <= until);
        more = true;
        const after = await tx
          .selectDistinct({ entityId: specChanges.entityId })
          .from(specChanges)
          .where(
            and(
              eq(specChanges.projectId, project.id),
              eq(specChanges.sync, "pending"),
              gt(specChanges.id, until),
            ),
          );
        for (const row of after) later.add(row.entityId);
        const touched = taken.map((change) => change.entityId).filter((id) => later.has(id));
        if (touched.length > 0) {
          const copies = await tx
            .select({ entityId: versionEntities.entityId, data: versionEntities.data })
            .from(versionEntities)
            .where(
              and(
                eq(versionEntities.versionId, cut.versionId),
                inArray(versionEntities.entityId, touched),
              ),
            );
          for (const copy of copies) if (copy.entityId) atCut.set(copy.entityId, copy.data);
        }
      }
      const entityIds = [...new Set(taken.map((change) => change.entityId))];
      const entities = (
        await tx.select().from(specEntities).where(inArray(specEntities.id, entityIds))
      ).map((entity) => {
        const signed = atCut.get(entity.id);
        return signed === undefined ? entity : { ...entity, data: signed };
      });
      const versions = await readVersions(tx, project.id);
      const files: PlannedFile[] = [];
      for (const entity of entities) {
        if (entity.deletedAt !== null) {
          if (entity.committedBlobSha !== null) {
            files.push({
              entityId: entity.id,
              path: entity.path,
              content: null,
              blobSha: null,
              data: null,
            });
          }
          continue;
        }
        const codec = deps.codecs.get(entity.kind);
        // `versions.yaml` and `planned_for` are format 3: neither is written while framing is off.
        if (codec.generated && !deps.versioned) continue;
        const plannedFor =
          deps.versioned && codec.plannable && versions.length > 0
            ? plannedForOf(versions, entity.plannedVersionId)
            : undefined;
        const content = codec.emit(entity.data, plannedFor);
        const sha = blobSha(content);
        // A file that moves is written where it now goes and removed from where it was, even when it says the same.
        const path = codec.relocate?.(entity.data, entity.path) ?? entity.path;
        if (path === entity.path && sha === entity.committedBlobSha) continue;
        if (path !== entity.path && entity.committedBlobSha !== null) {
          files.push({
            entityId: entity.id,
            path: entity.path,
            content: null,
            blobSha: null,
            data: null,
            movedAway: true,
          });
        }
        files.push({
          entityId: entity.id,
          path,
          content,
          blobSha: sha,
          ...(path === entity.path ? {} : { movedTo: path }),
          data: entity.data,
          ...(plannedFor === undefined ? {} : { plannedFor }),
        });
      }
      // The planned evolutions of the touched elements (KO-604), format 3 only: each file under
      // `versions/vX.Y.Z/evolutions/` written, moved (a renumbered version, a moved feature) or removed.
      if (deps.versioned) {
        const settled = entities.filter((entity) => !later.has(entity.id));
        files.push(...(await evolutionFiles(deps, tx, settled, versions)));
      }
      const from = taken[0]?.id ?? 0;
      const to = taken.at(-1)?.id ?? 0;
      return {
        changes: taken,
        files,
        more,
        inflight: (baseSha: string): InflightCommit => ({
          fromChangeId: from,
          toChangeId: to,
          baseSha,
          files: files
            .filter((file) => !file.movedAway)
            .map(({ entityId, blobSha: sha, data, plannedFor, movedTo, evolutionId, path }) =>
              evolutionId === undefined
                ? {
                    entityId,
                    blobSha: sha,
                    data,
                    ...(plannedFor === undefined ? {} : { plannedFor }),
                    ...(movedTo === undefined ? {} : { path: movedTo }),
                  }
                : { entityId, evolutionId, blobSha: sha, data, path },
            ),
        }),
      };
    },
    { isolationLevel: "repeatable read" },
  );
}

/**
 * The files of the planned evolutions of these elements (KO-604): each live one written under its version's folder, in
 * the same format as the element's own file (its `planned_for` stays the base's, in the main tree); a moved one written
 * where it now goes and removed from where it was; a removed one, or one of a deleted element, removed.
 */
async function evolutionFiles(
  deps: SyncDeps,
  tx: Executor,
  entities: readonly (typeof specEntities.$inferSelect)[],
  versions: readonly VersionRow[],
): Promise<PlannedFile[]> {
  if (entities.length === 0) return [];
  const rows = await tx
    .select()
    .from(specEvolutions)
    .where(
      and(
        inArray(
          specEvolutions.entityId,
          entities.map((entity) => entity.id),
        ),
        or(isNull(specEvolutions.deletedAt), isNotNull(specEvolutions.committedBlobSha)),
      ),
    );
  const files: PlannedFile[] = [];
  for (const row of rows) {
    const entity = entities.find((item) => item.id === row.entityId);
    if (!entity) continue;
    const codec = deps.codecs.get(entity.kind);
    const version = versions.find((item) => item.id === row.versionId);
    const removed = row.deletedAt !== null || entity.deletedAt !== null || version === undefined;
    const gone = {
      entityId: entity.id,
      evolutionId: row.id,
      content: null,
      blobSha: null,
      data: null,
    };
    if (removed) {
      if (row.committedBlobSha !== null && row.committedPath !== null) {
        files.push({ ...gone, path: row.committedPath });
      }
      continue;
    }
    const content = codec.emit(row.data);
    const sha = blobSha(content);
    const path = evolutionPathOf(
      formatVersion(version),
      codec.relocate?.(entity.data, entity.path) ?? entity.path,
    );
    if (path === row.committedPath && sha === row.committedBlobSha) continue;
    if (row.committedPath !== null && path !== row.committedPath && row.committedBlobSha !== null) {
      files.push({ ...gone, path: row.committedPath, movedAway: true });
    }
    files.push({
      entityId: entity.id,
      evolutionId: row.id,
      path,
      content,
      blobSha: sha,
      data: row.data,
    });
  }
  return files;
}

async function finalizeCommit(
  deps: SyncDeps,
  projectId: string,
  inflight: InflightCommit,
  sha: string,
): Promise<void> {
  await deps.db.transaction(async (tx) => {
    await tx
      .update(specChanges)
      .set({ sync: "committed", commitSha: sha })
      .where(
        and(
          eq(specChanges.projectId, projectId),
          eq(specChanges.sync, "pending"),
          notInArray(specChanges.kind, heldKinds(deps)),
          gte(specChanges.id, inflight.fromChangeId),
          lte(specChanges.id, inflight.toChangeId),
        ),
      );
    for (const file of inflight.files) {
      if (file.evolutionId !== undefined) {
        await tx
          .update(specEvolutions)
          .set({
            committedBlobSha: file.blobSha,
            committedData: file.data,
            committedPath: file.blobSha === null ? null : (file.path ?? null),
          })
          .where(eq(specEvolutions.id, file.evolutionId));
        continue;
      }
      await tx
        .update(specEntities)
        .set({
          committedBlobSha: file.blobSha,
          committedData: file.data,
          committedPlannedFor: plannedText(file.plannedFor),
          ...(file.path === undefined ? {} : { path: file.path }),
        })
        .where(eq(specEntities.id, file.entityId));
    }
    const [{ pending } = { pending: 0 }] = await tx
      .select({ pending: sql<number>`count(*)::int` })
      .from(specChanges)
      .where(
        and(
          eq(specChanges.projectId, projectId),
          eq(specChanges.sync, "pending"),
          notInArray(specChanges.kind, heldKinds(deps)),
        ),
      );
    await tx
      .update(projectSync)
      .set({
        committedSha: sha,
        committedChangeId: inflight.toChangeId,
        inflight: null,
        status: pending > 0 ? "pending" : "idle",
        attempts: 0,
        lastError: null,
        retryAt: null,
        updatedAt: now(deps),
      })
      .where(eq(projectSync.projectId, projectId));
    await publish(tx, await readSyncStatus(tx, projectId));
  });
}

/** The head is not the one the database knows: either our own commit not recorded yet, or a foreign push. */
async function reconcileHead(
  deps: SyncDeps,
  project: Project,
  state: State,
  head: { sha: string; message: string },
): Promise<void> {
  if (state.inflight !== null) {
    const range = changesOfCommit(project.id, head.message);
    if (range?.to === state.inflight.toChangeId && range.from === state.inflight.fromChangeId) {
      await finalizeCommit(deps, project.id, state.inflight, head.sha);
      return;
    }
  }
  await importHead(deps, project, head.sha);
}

type Incoming = {
  readonly path: string;
  readonly kind: string;
  readonly key: string | undefined;
  readonly sha: string | null;
  readonly data: EntityData | null;
  readonly entityId: string | undefined;
  /** What the pushed file says of `planned_for`; undefined when it says nothing (the first version). */
  readonly plannedFor?: string | null;
  /** Read from an older format of its kind at the same path (KO-1301): written again at the next commit. */
  readonly legacy?: boolean;
};

/**
 * Import of a push made outside Koklo: only the files whose blob differs from the one the database knows are read.
 * Each item is then merged three ways with what the team changed and has not committed yet.
 */
async function importHead(deps: SyncDeps, project: Project, headSha: string): Promise<void> {
  const listing = await deps.git.listFiles(headSha);
  const known = await deps.db
    .select({
      id: specEntities.id,
      kind: specEntities.kind,
      key: specEntities.key,
      path: specEntities.path,
      committedBlobSha: specEntities.committedBlobSha,
    })
    .from(specEntities)
    .where(eq(specEntities.projectId, project.id));
  const byPath = new Map(known.map((entity) => [entity.path, entity]));
  const seen = new Set<string>();
  const incoming: Incoming[] = [];
  const versions = await readVersions(deps.db, project.id);
  /** Generated files changed outside Koklo: Koklo's content goes back. */
  const overwritten: { readonly entityId: string; readonly sha: string | null }[] = [];
  // Planned evolutions (KO-604), read from `versions/vX.Y.Z/evolutions/` in format 3 only.
  const knownEvolutions = deps.versioned
    ? await deps.db
        .select({
          id: specEvolutions.id,
          committedPath: specEvolutions.committedPath,
          committedBlobSha: specEvolutions.committedBlobSha,
          kind: specEntities.kind,
          key: specEntities.key,
        })
        .from(specEvolutions)
        .innerJoin(specEntities, eq(specEntities.id, specEvolutions.entityId))
        .where(
          and(eq(specEvolutions.projectId, project.id), isNotNull(specEvolutions.committedPath)),
        )
    : [];
  const evolutionAt = new Map(knownEvolutions.map((row) => [row.committedPath, row]));
  const incomingEvolutions: IncomingEvolution[] = [];
  const seenEvolutions = new Set<string>();
  for (const file of listing) {
    const path = specRelative(project, file.path);
    if (path === undefined) continue;
    const evolution = parseEvolutionPath(path);
    if (evolution) {
      if (!deps.versioned) continue;
      seenEvolutions.add(path);
      const known = evolutionAt.get(path);
      if (known?.committedBlobSha === file.sha) continue;
      const owner = deps.codecs.forPath(evolution.path);
      if (!owner?.plannable || heldOff(deps, owner)) {
        continue;
      }
      const parsed = owner.parse(evolution.path, await deps.git.readFile(headSha, file.path));
      if (!parsed.ok) continue;
      incomingEvolutions.push({
        path,
        number: evolution.number,
        kind: owner.kind,
        key: parsed.key,
        sha: file.sha,
        data: parsed.data,
      });
      continue;
    }
    const codec = deps.codecs.forPath(path);
    if (!codec) continue;
    seen.add(path);
    // While framing is off, `versions.yaml` is a file Koklo knows nothing of, as in v0.1.0.
    if (codec.generated && !deps.versioned) continue;
    // Nor is a module's spec read while the module is off (`functional`, `design`, `data`…).
    if (heldOff(deps, codec)) continue;
    const entity = byPath.get(path);
    if (entity?.committedBlobSha === file.sha) continue;
    if (codec.generated) {
      if (entity) overwritten.push({ entityId: entity.id, sha: file.sha });
      continue;
    }
    const parsed = codec.parse(path, await deps.git.readFile(headSha, file.path));
    if (!parsed.ok) continue;
    // While framing is off, a `planned_for` is read past and changes nothing.
    const plannedFor = deps.versioned ? parsed.plannedFor : undefined;
    // A version the project does not have is a validation error: the file is not imported.
    if (plannedFor && idOfPlanned(versions, plannedFor) === undefined) continue;
    incoming.push({
      path,
      kind: codec.kind,
      key: parsed.key,
      sha: file.sha,
      data: parsed.data,
      entityId: entity?.id,
      ...(plannedFor === undefined ? {} : { plannedFor }),
      ...(parsed.legacy ? { legacy: true } : {}),
    });
  }
  for (const entity of known) {
    if (
      entity.committedBlobSha !== null &&
      !seen.has(entity.path) &&
      deps.codecs.forPath(entity.path) &&
      !heldOff(deps, deps.codecs.forPath(entity.path))
    ) {
      if (deps.codecs.forPath(entity.path)?.generated) {
        if (deps.versioned) overwritten.push({ entityId: entity.id, sha: null });
        continue;
      }
      incoming.push({
        path: entity.path,
        kind: entity.kind,
        key: entity.key,
        sha: null,
        data: null,
        entityId: entity.id,
      });
    }
  }

  for (const known of knownEvolutions) {
    const path = known.committedPath as string;
    const evolution = parseEvolutionPath(path);
    if (known.committedBlobSha === null || seenEvolutions.has(path) || !evolution) continue;
    if (heldOff(deps, deps.codecs.forPath(evolution.path))) continue;
    incomingEvolutions.push({
      path,
      number: evolution.number,
      kind: known.kind,
      key: known.key,
      sha: null,
      data: null,
    });
  }

  // A file moved by hand (a feature dragged to another group's folder) is one element at a new path, not a deletion and
  // a creation: the two halves are paired by key. Only the Functional spec's files: any other kind behaves as before.
  for (const gone of incoming.filter((item) => item.data === null)) {
    if (!functionalOn(deps) || !isFunctional(deps.codecs.forPath(gone.path))) continue;
    const at = incoming.findIndex(
      (item) =>
        item.entityId === undefined &&
        item.kind === gone.kind &&
        item.key === gone.key &&
        item.data,
    );
    const arrived = incoming[at];
    if (!arrived || gone.entityId === undefined) continue;
    incoming[at] = { ...arrived, entityId: gone.entityId };
    incoming.splice(incoming.indexOf(gone), 1);
  }

  await deps.db.transaction(async (tx) => {
    // A freeze is either committed before this import reads the versions, or waits for it.
    if (
      [...incoming, ...incomingEvolutions].some((item) => isFunctional(deps.codecs.get(item.kind)))
    ) {
      await lockFunctionalSpec(tx, project.organizationId, project.id);
    }
    for (const item of incoming) {
      await applyIncoming(deps, tx, project.id, headSha, item, versions);
    }
    await migrateIncoming(deps, tx, project.id, incoming);
    for (const item of incomingEvolutions) {
      await applyIncomingEvolution(deps, tx, project.id, headSha, item, versions);
    }
    for (const file of overwritten) await queueRewrite(tx, file);
    await tx
      .update(projectSync)
      .set({ committedSha: headSha, inflight: null, updatedAt: now(deps) })
      .where(eq(projectSync.projectId, project.id));
    await publish(tx, await readSyncStatus(tx, project.id));
  });
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * The files just imported that are in an older format of their kind (a legacy `S-01.json` screen, KO-701): each is
 * queued to be written again, so the next commit moves it to its current path and format.
 */
async function migrateIncoming(
  deps: SyncDeps,
  tx: Tx,
  projectId: string,
  incoming: readonly Incoming[],
): Promise<void> {
  for (const item of incoming) {
    const codec = deps.codecs.get(item.kind);
    if (item.data === null || !(item.legacy || codec.migrates?.(item.path))) continue;
    const [entity] = await tx
      .select({ id: specEntities.id, path: specEntities.path })
      .from(specEntities)
      .where(
        and(
          eq(specEntities.projectId, projectId),
          eq(specEntities.kind, item.kind),
          eq(specEntities.key, item.key ?? ""),
        ),
      );
    if (entity?.path === item.path) await queueRewrite(tx, { entityId: entity.id, sha: item.sha });
  }
}

/** A pushed evolution file (KO-604), or the removal of one Koklo had committed (`data` null). */
type IncomingEvolution = {
  readonly path: string;
  /** The version's number, from the folder. */
  readonly number: string;
  readonly kind: string;
  readonly key: string;
  readonly sha: string | null;
  readonly data: EntityData | null;
};

/**
 * Imports a pushed evolution (KO-604), merged three ways with what the team changed and has not committed yet, as an
 * element is. Not imported: an evolution of an unknown version or element, or one the element may not have there (in
 * its own version or a lower one). A push into a signed version, or a merge that conflicts, is refused: Koklo's
 * evolution stays and the next commit writes it back.
 */
async function applyIncomingEvolution(
  deps: SyncDeps,
  tx: Tx,
  projectId: string,
  headSha: string,
  item: IncomingEvolution,
  versions: readonly VersionRow[],
): Promise<void> {
  const version = versions.find((row) => formatVersion(row) === item.number);
  if (!version) return;
  const [entity] = await tx
    .select()
    .from(specEntities)
    .where(
      and(
        eq(specEntities.projectId, projectId),
        eq(specEntities.kind, item.kind),
        eq(specEntities.key, item.key),
        isNull(specEntities.deletedAt),
      ),
    )
    .for("update");
  if (!entity) return;
  const [existing] = await tx
    .select()
    .from(specEvolutions)
    .where(and(eq(specEvolutions.entityId, entity.id), eq(specEvolutions.versionId, version.id)))
    .for("update");
  const base = versions.find((row) => row.id === entity.plannedVersionId);
  const above = base !== undefined && compareVersions(version, base) > 0;
  if (!above) return;
  const committed = {
    committedBlobSha: item.sha,
    committedData: item.data,
    committedPath: item.sha === null ? null : item.path,
  };
  const ours = existing && existing.deletedAt === null ? existing.data : null;
  const [{ open } = { open: 0 }] = await tx
    .select({ open: sql<number>`count(*)::int` })
    .from(specChanges)
    .where(
      and(
        eq(specChanges.entityId, entity.id),
        eq(specChanges.targetVersionId, version.id),
        inArray(specChanges.sync, ["pending", "conflict"]),
      ),
    );
  const refused = isSigned(version.state as VersionState);
  const result = refused
    ? { ok: false as const, fields: ["*"] }
    : open === 0
      ? { ok: true as const, data: item.data }
      : merge3(existing?.committedData ?? null, ours, item.data);
  const at = now(deps);
  if (!result.ok) {
    // Koklo's value stays: what git now holds is recorded, so that the next commit writes Koklo's back.
    if (!existing) return;
    await tx.update(specEvolutions).set(committed).where(eq(specEvolutions.id, existing.id));
    if (open === 0) {
      await tx.insert(specChanges).values({
        projectId,
        entityId: entity.id,
        targetVersionId: version.id,
        kind: entity.kind,
        key: entity.key,
        op: ours === null ? "delete" : "upsert",
        before: ours,
        after: ours,
        version: existing.version,
        authorId: KOKLO.id,
        authorName: KOKLO.name,
        authorEmail: KOKLO.email,
      });
      await markPending(tx, projectId, at);
    }
    return;
  }
  const merged = result.data;
  const changed = !sameJson(merged, ours);
  const revision = changed ? (existing?.version ?? 0) + 1 : (existing?.version ?? 0);
  if (existing) {
    await tx
      .update(specEvolutions)
      .set({
        ...committed,
        ...(changed
          ? {
              data: merged ?? existing.data,
              version: revision,
              baseEntityVersion: entity.version,
              deletedAt: merged === null ? at : null,
              updatedAt: at,
              updatedBy: "git",
            }
          : {}),
      })
      .where(eq(specEvolutions.id, existing.id));
  } else if (merged !== null) {
    await tx.insert(specEvolutions).values({
      projectId,
      entityId: entity.id,
      versionId: version.id,
      data: merged,
      baseEntityVersion: entity.version,
      ...committed,
      updatedBy: "git",
    });
  }
  if (!changed) return;
  const [change] = await tx
    .insert(specChanges)
    .values({
      projectId,
      entityId: entity.id,
      targetVersionId: version.id,
      kind: entity.kind,
      key: entity.key,
      op: merged === null ? "delete" : "upsert",
      before: ours,
      after: merged,
      version: revision,
      authorId: "git",
      authorName: "GitHub",
      authorEmail: "noreply@github.com",
      origin: "git",
      sync: "imported",
      commitSha: headSha,
    })
    .returning({ id: specChanges.id });
  if (change) {
    await publish(tx, {
      type: "entity.changed",
      projectId,
      changeId: change.id,
      kind: entity.kind,
      key: entity.key,
      version: revision,
      deleted: merged === null,
      origin: "git",
      targetVersionId: version.id,
    });
  }
}

/** A pending change of Koklo's own content, so that the next commit writes it over what was pushed. */
async function queueRewrite(
  tx: Tx,
  file: { readonly entityId: string; readonly sha: string | null },
): Promise<void> {
  const [entity] = await tx
    .select()
    .from(specEntities)
    .where(eq(specEntities.id, file.entityId))
    .for("update");
  if (!entity || entity.deletedAt !== null) return;
  await tx
    .update(specEntities)
    .set({ committedBlobSha: file.sha })
    .where(eq(specEntities.id, entity.id));
  await tx.insert(specChanges).values({
    projectId: entity.projectId,
    entityId: entity.id,
    kind: entity.kind,
    key: entity.key,
    op: "upsert",
    before: entity.data,
    after: entity.data,
    version: entity.version,
    authorId: KOKLO.id,
    authorName: KOKLO.name,
    authorEmail: KOKLO.email,
    sync: "pending",
  });
}

async function applyIncoming(
  deps: SyncDeps,
  tx: Tx,
  projectId: string,
  headSha: string,
  item: Incoming,
  versions: readonly VersionRow[],
): Promise<void> {
  const [entity] = item.entityId
    ? await tx.select().from(specEntities).where(eq(specEntities.id, item.entityId)).for("update")
    : await tx
        .select()
        .from(specEntities)
        .where(
          and(
            eq(specEntities.projectId, projectId),
            eq(specEntities.kind, item.kind),
            eq(specEntities.key, item.key ?? ""),
          ),
        )
        .for("update");
  // Whether git has a say on where this element is planned.
  const planning =
    deps.versioned === true && deps.codecs.has(item.kind) && deps.codecs.get(item.kind).plannable;
  const pushed = item.data;
  const at = now(deps);
  // A file without `planned_for` is planned for the first version.
  const theirPlanned =
    item.plannedFor === undefined ? firstVersionOf(versions) : (item.plannedFor ?? null);
  // What a signed or frozen version holds of the Functional spec is not rewritten by a push (KO-407). Only while
  // `functional` is previewed: without it these files are not read at all.
  const guarded = deps.codecs.has(item.kind) && isFunctional(deps.codecs.get(item.kind));
  const locked = guarded ? await lockedFunctionalVersions(tx, versions) : [];

  if (entity === undefined) {
    if (pushed === null || item.key === undefined) return;
    // Otherwise the database plans a new plannable element by itself.
    if (planning) await planExplicitly(tx);
    // A new file cannot add to a locked version: it is kept for "Later", and Koklo writes it back so.
    const refused =
      planning && lockedAmong(locked, [idOfPlanned(versions, theirPlanned)]) !== undefined;
    const [created] = await tx
      .insert(specEntities)
      .values({
        projectId,
        kind: item.kind,
        key: item.key,
        path: item.path,
        data: pushed,
        ...(planning
          ? { plannedVersionId: refused ? null : (idOfPlanned(versions, theirPlanned) ?? null) }
          : {}),
        committedBlobSha: item.sha,
        committedData: pushed,
        committedPlannedFor: plannedText(item.plannedFor),
        updatedBy: "git",
      })
      .returning();
    if (created)
      await recordImport(
        tx,
        projectId,
        headSha,
        created.id,
        item.kind,
        item.key,
        null,
        pushed,
        created.version,
      );
    if (created && refused) await queueRewrite(tx, { entityId: created.id, sha: item.sha });
    return;
  }

  // `planned_for` is merged with the fields, as one more of them, when any side moved it.
  const basePlanned =
    entity.committedPlannedFor === null
      ? firstVersionOf(versions)
      : entity.committedPlannedFor === "later"
        ? null
        : entity.committedPlannedFor;
  const ourPlanned = plannedForOf(versions, entity.plannedVersionId);
  const moved =
    planning && versions.length > 0 && (ourPlanned !== basePlanned || theirPlanned !== basePlanned);
  const withPlanned = (data: EntityData | null, planned: string | null): EntityData | null =>
    data === null || !moved ? data : { ...data, planned_for: plannedText(planned) };
  const base = withPlanned(entity.committedData, basePlanned);
  const ours = withPlanned(entity.deletedAt === null ? entity.data : null, ourPlanned);
  const theirs = withPlanned(pushed, theirPlanned);
  const [{ open } = { open: 0 }] = await tx
    .select({ open: sql<number>`count(*)::int` })
    .from(specChanges)
    .where(
      and(eq(specChanges.entityId, entity.id), inArray(specChanges.sync, ["pending", "conflict"])),
    );
  // A frozen kind (a published idea version) is never rewritten by a push: any difference is a conflict, whatever
  // the team has pending, and Koklo's value stays.
  const frozen = deps.codecs.has(entity.kind) && deps.codecs.get(entity.kind).immutable === true;
  // Unless git says what it already said (`theirs` is `base`): then only the team changed it, before the freeze.
  const held =
    guarded &&
    !sameJson(ours, theirs) &&
    !(open > 0 && sameJson(theirs, base)) &&
    lockedAmong(
      locked,
      entity.kind === "functional.group"
        ? await groupVersionIds(tx, projectId, entity.key)
        : [
            entity.plannedVersionId,
            ...(moved ? [idOfPlanned(versions, basePlanned)] : []),
            ...(moved && pushed !== null ? [idOfPlanned(versions, theirPlanned)] : []),
          ],
    ) !== undefined;
  const result =
    held || (frozen && ours !== null && !sameJson(ours, theirs))
      ? { ok: false as const, fields: ["*"] as readonly string[] }
      : open === 0
        ? { ok: true as const, data: theirs }
        : merge3(base, ours, theirs);

  if (result.ok) {
    const changed = !sameJson(result.data, ours);
    const version = changed ? entity.version + 1 : entity.version;
    const { planned_for: merged, ...data } = result.data ?? {};
    const replanned =
      typeof merged === "string"
        ? { plannedVersionId: idOfPlanned(versions, merged === "later" ? null : merged) ?? null }
        : {};
    await tx
      .update(specEntities)
      .set({
        data: result.data === null ? entity.data : data,
        ...replanned,
        deletedAt: result.data === null ? (entity.deletedAt ?? at) : null,
        path: item.path,
        version,
        committedBlobSha: item.sha,
        committedData: pushed,
        committedPlannedFor: plannedText(item.plannedFor),
        updatedAt: changed ? at : entity.updatedAt,
      })
      .where(eq(specEntities.id, entity.id));
    if (changed) {
      await recordImport(
        tx,
        projectId,
        headSha,
        entity.id,
        entity.kind,
        entity.key,
        ours,
        result.data,
        version,
      );
    }
    return;
  }

  // Conflict: the team's value stays displayed, its changes wait for a decision.
  await tx
    .update(specEntities)
    .set({
      committedBlobSha: item.sha,
      committedData: pushed,
      committedPlannedFor: plannedText(item.plannedFor),
      // A file moved by hand: keeping Koklo's value then moves it back.
      ...(guarded && item.sha !== null ? { path: item.path } : {}),
    })
    .where(eq(specEntities.id, entity.id));
  await tx
    .update(specChanges)
    .set({ sync: "conflict" })
    .where(and(eq(specChanges.entityId, entity.id), eq(specChanges.sync, "pending")));
  const [existing] = await tx
    .select({ id: syncConflicts.id })
    .from(syncConflicts)
    .where(and(eq(syncConflicts.entityId, entity.id), isNull(syncConflicts.resolvedAt)));
  let conflictId: string;
  if (existing) {
    conflictId = existing.id;
    await tx
      .update(syncConflicts)
      .set({ theirs, theirsSha: headSha, fields: [...result.fields] })
      .where(eq(syncConflicts.id, existing.id));
  } else {
    const [created] = await tx
      .insert(syncConflicts)
      .values({
        projectId,
        entityId: entity.id,
        base,
        ours,
        theirs,
        theirsSha: headSha,
        fields: [...result.fields],
      })
      .returning({ id: syncConflicts.id });
    conflictId = created?.id ?? "";
  }
  await publish(tx, {
    type: "conflict.created",
    projectId,
    conflictId,
    kind: entity.kind,
    key: entity.key,
  });
}

async function recordImport(
  tx: Tx,
  projectId: string,
  headSha: string,
  entityId: string,
  kind: string,
  key: string,
  before: EntityData | null,
  after: EntityData | null,
  version: number,
): Promise<void> {
  const [change] = await tx
    .insert(specChanges)
    .values({
      projectId,
      entityId,
      kind,
      key,
      op: after === null ? "delete" : "upsert",
      before,
      after,
      version,
      authorId: "git",
      authorName: "GitHub",
      authorEmail: "noreply@github.com",
      origin: "git",
      sync: "imported",
      commitSha: headSha,
    })
    .returning({ id: specChanges.id });
  if (change) {
    await publish(tx, {
      type: "entity.changed",
      projectId,
      changeId: change.id,
      kind,
      key,
      version,
      deleted: after === null,
      origin: "git",
    });
  }
}
