import {
  type Database,
  projectSync,
  projects,
  specChanges,
  specEntities,
  syncConflicts,
} from "@koklo/db";
import { and, eq, isNull } from "drizzle-orm";
import { publish, readSyncStatus } from "./events.ts";
import {
  groupVersionIds,
  LockedVersionError,
  lockedAmong,
  lockedFunctionalVersions,
  lockFunctionalSpec,
} from "./locks.ts";
import { idOfPlanned, readVersions } from "./versions.ts";
import type { Author } from "./write.ts";

export class ConflictNotFoundError extends Error {
  constructor() {
    super("Conflit introuvable ou déjà résolu.");
    this.name = "ConflictNotFoundError";
  }
}

/**
 * Resolves a conflict. `ours`: the team's value goes back to GitHub. `theirs`: GitHub's value replaces
 * the team's, whose conflicting changes are closed without being committed. While `functional` is previewed, git's
 * value is refused for what a signed or frozen version holds of the Functional spec (`LockedVersionError`, KO-407).
 */
export async function resolveConflict(
  db: Database,
  input: {
    projectId: string;
    conflictId: string;
    choice: "ours" | "theirs";
    author: Author;
    functional?: boolean;
  },
): Promise<void> {
  await db.transaction(async (tx) => {
    if (input.functional && input.choice === "theirs") {
      const [project] = await tx
        .select({ organizationId: projects.organizationId })
        .from(projects)
        .where(eq(projects.id, input.projectId));
      // Before any row is read: a freeze is either done or waits.
      if (project) await lockFunctionalSpec(tx, project.organizationId, input.projectId);
    }
    const [conflict] = await tx
      .select()
      .from(syncConflicts)
      .where(
        and(
          eq(syncConflicts.id, input.conflictId),
          eq(syncConflicts.projectId, input.projectId),
          isNull(syncConflicts.resolvedAt),
        ),
      )
      .for("update");
    if (!conflict) throw new ConflictNotFoundError();
    const [entity] = await tx
      .select()
      .from(specEntities)
      .where(eq(specEntities.id, conflict.entityId))
      .for("update");
    if (!entity) throw new ConflictNotFoundError();

    if (input.choice === "ours") {
      const reopened = await tx
        .update(specChanges)
        .set({ sync: "pending" })
        .where(and(eq(specChanges.entityId, entity.id), eq(specChanges.sync, "conflict")))
        .returning({ id: specChanges.id });
      if (reopened.length === 0 && entity.deletedAt === null) {
        // A frozen item that git changed has no pending change of ours: write one, so that Koklo's value is
        // committed over the one pushed.
        await tx.insert(specChanges).values({
          projectId: input.projectId,
          entityId: entity.id,
          kind: entity.kind,
          key: entity.key,
          op: "upsert",
          before: entity.data,
          after: entity.data,
          version: entity.version,
          authorId: input.author.id,
          authorName: input.author.name,
          authorEmail: input.author.email,
          sync: "pending",
        });
      }
      await tx
        .insert(projectSync)
        .values({ projectId: input.projectId, status: "pending" })
        .onConflictDoUpdate({ target: projectSync.projectId, set: { status: "pending" } });
    } else {
      const version = entity.version + 1;
      const theirs = conflict.theirs;
      // A conflict where `planned_for` moved carries it beside the fields.
      const { planned_for: planned, ...data } = theirs ?? {};
      const planning =
        typeof planned === "string"
          ? {
              plannedVersionId:
                idOfPlanned(
                  await readVersions(tx, input.projectId),
                  planned === "later" ? null : planned,
                ) ?? null,
            }
          : {};
      if (input.functional && entity.kind.startsWith("functional.")) {
        const locked = await lockedFunctionalVersions(tx, await readVersions(tx, input.projectId));
        const held = lockedAmong(
          locked,
          entity.kind === "functional.group"
            ? await groupVersionIds(tx, input.projectId, entity.key)
            : [entity.plannedVersionId, planning.plannedVersionId],
        );
        if (held) throw new LockedVersionError(held);
      }
      await tx
        .update(specEntities)
        .set({
          data: theirs === null ? entity.data : data,
          ...planning,
          deletedAt: theirs === null ? new Date() : null,
          version,
          updatedAt: new Date(),
          updatedBy: input.author.id,
        })
        .where(eq(specEntities.id, entity.id));
      await tx
        .update(specChanges)
        .set({ sync: "committed", commitSha: conflict.theirsSha })
        .where(and(eq(specChanges.entityId, entity.id), eq(specChanges.sync, "conflict")));
      const [change] = await tx
        .insert(specChanges)
        .values({
          projectId: input.projectId,
          entityId: entity.id,
          kind: entity.kind,
          key: entity.key,
          op: theirs === null ? "delete" : "upsert",
          before: entity.deletedAt === null ? entity.data : null,
          after: theirs,
          version,
          authorId: input.author.id,
          authorName: input.author.name,
          authorEmail: input.author.email,
          sync: "committed",
          commitSha: conflict.theirsSha,
        })
        .returning({ id: specChanges.id });
      if (change) {
        await publish(tx, {
          type: "entity.changed",
          projectId: input.projectId,
          changeId: change.id,
          kind: entity.kind,
          key: entity.key,
          version,
          deleted: theirs === null,
          origin: "koklo",
        });
      }
    }
    await tx
      .update(syncConflicts)
      .set({ resolvedAt: new Date(), resolution: input.choice })
      .where(eq(syncConflicts.id, conflict.id));
    await publish(tx, await readSyncStatus(tx, input.projectId));
  });
}
