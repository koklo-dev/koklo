import type { ActorKind } from "@koklo/db";
import type { Actor, Door, OperationContext } from "@koklo/kit";

/** Where an action happens, who does it and through which door: what events and log entries record. */
export interface ActionScope {
  readonly organizationId: string;
  readonly spaceId: string | null;
  readonly projectId: string | null;
  readonly actor: Actor;
  readonly door: Door | null;
}

export function scopeOf(ctx: OperationContext, door: Door | null): ActionScope {
  const { organizationId, spaceId, projectId, actor } = ctx;
  return { organizationId, spaceId, projectId, actor, door };
}

/** The columns shared by `core_events` and `core_activity`. */
export function scopeColumns(scope: ActionScope) {
  const { actor } = scope;
  return {
    organizationId: scope.organizationId,
    spaceId: scope.spaceId,
    projectId: scope.projectId,
    actorKind: actor.kind,
    userId: actor.kind === "system" ? null : actor.userId,
    actorId: actor.kind === "agent" ? actor.agentId : actor.kind === "app" ? actor.appId : null,
    door: scope.door,
  };
}

export function actorOfColumns(row: {
  readonly actorKind: ActorKind;
  readonly userId: string | null;
  readonly actorId: string | null;
}): Actor {
  // A person erased since keeps her entries, without her id (`user_id` set to null).
  const userId = row.userId ?? "";
  switch (row.actorKind) {
    case "person":
      return { kind: "person", userId };
    case "agent":
      return { kind: "agent", userId, agentId: row.actorId ?? "" };
    case "app":
      return { kind: "app", userId, appId: row.actorId ?? "" };
    default:
      return { kind: "system" };
  }
}
