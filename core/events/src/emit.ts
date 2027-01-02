import { coreEvents, type Executor } from "@koklo/db";
import type { KitEmit } from "@koklo/kit";
import { sql } from "drizzle-orm";
import type { EventCatalog } from "./catalog.ts";
import { type ActionScope, scopeColumns } from "./scope.ts";

/** One Postgres channel for module events: the worker wakes up on it, the API relays it to screens (SSE). */
export const MODULE_EVENTS_CHANNEL = "koklo_module_events";

/**
 * What goes through `pg_notify`: ids only, never the payload, which may exceed the 8000-byte limit of a notification
 * and may hold data a screen is not allowed to read. Screens reload what they show; the worker reads the row.
 */
export interface EventNotice {
  readonly type: "module.event";
  readonly eventId: string;
  readonly name: string;
  /** The module that emitted it (`tickets` for `tickets.changed`): a screen reads again that module's data only. */
  readonly module: string;
  readonly organizationId: string;
  readonly spaceId: string | null;
  readonly projectId: string | null;
}

/**
 * `ctx.emit` bound to the action's transaction. The row and the notification are both transactional: when the action
 * fails later, the event is rolled back and nobody is notified.
 */
export function createEmit(
  db: Executor,
  catalog: EventCatalog,
  scope: ActionScope,
  emitterModuleId: string,
): KitEmit {
  return async (name, payload) => {
    if (!name.startsWith(`${emitterModuleId}.`)) {
      throw new Error(
        `Module ${emitterModuleId} cannot emit ${name}: a module emits its own events.`,
      );
    }
    const schema = catalog.schemaOf(name);
    if (!schema) throw new Error(`Event ${name} is not declared in the events of its module.`);
    const parsed: unknown = await schema.parseAsync(payload);
    const [row] = await db
      .insert(coreEvents)
      .values({ ...scopeColumns(scope), name, payload: parsed ?? null })
      .returning({ id: coreEvents.id });
    if (!row) throw new Error(`Event ${name} was not written.`);
    const notice: EventNotice = {
      type: "module.event",
      eventId: row.id,
      name,
      module: emitterModuleId,
      organizationId: scope.organizationId,
      spaceId: scope.spaceId,
      projectId: scope.projectId,
    };
    await db.execute(sql`select pg_notify(${MODULE_EVENTS_CHANNEL}, ${JSON.stringify(notice)})`);
  };
}
