import { createHash } from "node:crypto";
import { coreEvents, type Database, type Executor } from "@koklo/db";
import type { AnySubscription, EmittedEvent, KitLogger, OperationContext } from "@koklo/kit";
import { asc, eq, inArray, isNull, sql } from "drizzle-orm";
import pg from "pg";
import type { PgBoss } from "pg-boss";
import { type EventCatalog, moduleIdOf } from "./catalog.ts";
import { createEmit, MODULE_EVENTS_CHANNEL } from "./emit.ts";
import { actorOfColumns } from "./scope.ts";

/** A subscriber gets 5 tries in all (the first run and 4 retries), then its delivery is marked as failed. */
export const SUBSCRIPTION_TRIES = 5;
const DISPATCH_BATCH = 100;

export interface DeliveryJob {
  readonly eventId: string;
}

/** Each subscription has its own queue: a crashing subscriber never holds back the others. */
export function subscriptionQueue(subscriptionId: string): string {
  return `subscription.${subscriptionId}`;
}

/**
 * The job id of one event for one subscriber, the same every time: dispatching an event twice (a crash between
 * sending the jobs and marking the event) never runs a subscriber twice, pg-boss ignores the second insert.
 */
export function deliveryId(eventId: string, subscriptionId: string): string {
  const hex = createHash("sha1").update(`${eventId}/${subscriptionId}`).digest("hex");
  const variant = ((Number.parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Hands the events not yet dispatched to their subscribers' queues, oldest first, and marks them. Several workers can
 * run it at once: each locks its own rows. Returns how many events were dispatched.
 */
export async function dispatchPendingEvents(
  db: Database,
  boss: PgBoss,
  catalog: EventCatalog,
): Promise<number> {
  return db.transaction(async (tx) => {
    const pending = await tx
      .select({ id: coreEvents.id, name: coreEvents.name })
      .from(coreEvents)
      .where(isNull(coreEvents.dispatchedAt))
      .orderBy(asc(coreEvents.occurredAt), asc(coreEvents.id))
      .limit(DISPATCH_BATCH)
      .for("update", { skipLocked: true });
    for (const event of pending) {
      for (const subscription of catalog.subscribersOf(event.name)) {
        const job: DeliveryJob = { eventId: event.id };
        await boss.send(subscriptionQueue(subscription.id), job, {
          id: deliveryId(event.id, subscription.id),
        });
      }
    }
    if (pending.length > 0) {
      await tx
        .update(coreEvents)
        .set({ dispatchedAt: sql`now()` })
        .where(
          inArray(
            coreEvents.id,
            pending.map((event) => event.id),
          ),
        );
    }
    return pending.length;
  });
}

async function loadEvent(db: Executor, eventId: string): Promise<EmittedEvent | undefined> {
  const [row] = await db.select().from(coreEvents).where(eq(coreEvents.id, eventId));
  if (!row) return undefined;
  return {
    id: row.id,
    name: row.name,
    payload: row.payload,
    organizationId: row.organizationId,
    spaceId: row.spaceId,
    projectId: row.projectId,
    actor: actorOfColumns(row),
    door: row.door,
    occurredAt: row.occurredAt,
  };
}

export interface SubscriptionWorkerOptions {
  readonly db: Database;
  readonly boss: PgBoss;
  readonly catalog: EventCatalog;
  /**
   * Builds a subscriber's context on its transaction, acting as the platform (`system`) in the event's organization,
   * space and project. `emit` is provided here: what a subscriber emits commits only if it succeeds.
   */
  /** The subscriber's context; may read the database first (the language and time zone it renders in, KO-023). */
  readonly contextFor: (
    db: Executor,
    event: EmittedEvent,
  ) => OperationContext | Promise<OperationContext>;
  readonly log: KitLogger;
  /**
   * Wraps each delivery job, retries included: the worker opens a trace per pg-boss job here (KO-017). Must call
   * `run` and rethrow its error, so the job is retried.
   */
  readonly aroundJob?: (job: DeliveryJobInfo, run: () => Promise<void>) => Promise<void>;
  /** First delay between two tries, doubled each time (5 s, 10 s, 20 s, 40 s by default). */
  readonly retryDelaySeconds?: number;
  /** To wake up as soon as an event is published (`LISTEN`); without it, only the periodic sweep dispatches. */
  readonly databaseUrl?: string;
  /** Safety net for missed notifications (a worker restarting, a lost connection). */
  readonly sweepIntervalMs?: number;
}

/** A delivery job as `aroundJob` sees it. */
export interface DeliveryJobInfo {
  readonly queue: string;
  readonly id: string;
  readonly retryCount: number;
  readonly subscriptionId: string;
}

export interface SubscriptionWorker {
  /** Dispatches every pending event now; resolves when none is left. */
  dispatch(): Promise<void>;
  stop(): Promise<void>;
}

async function deliver(
  options: SubscriptionWorkerOptions,
  subscription: AnySubscription,
  eventId: string,
): Promise<void> {
  const { db, catalog, contextFor } = options;
  await db.transaction(async (tx) => {
    const event = await loadEvent(tx, eventId);
    // Deleted with its organization since: nothing left to react to.
    if (!event) return;
    const base = await contextFor(tx, event);
    const emit = createEmit(
      tx,
      catalog,
      { ...event, actor: { kind: "system" }, door: null },
      moduleIdOf(subscription.id),
    );
    await subscription.run({ event, ctx: { ...base, emit } });
  });
}

async function workOn(options: SubscriptionWorkerOptions, subscription: AnySubscription) {
  const { boss, log } = options;
  const queue = subscriptionQueue(subscription.id);
  const retryDelay = options.retryDelaySeconds ?? 5;
  const retries = { retryLimit: SUBSCRIPTION_TRIES - 1, retryDelay, retryBackoff: retryDelay > 0 };
  // Already there after the first start: keep its retry settings in step with this code.
  if (await boss.getQueue(queue)) await boss.updateQueue(queue, retries);
  else await boss.createQueue(queue, retries);
  const around = options.aroundJob ?? ((_job, run) => run());
  const id = await boss.work<DeliveryJob>(queue, { pollingIntervalSeconds: 0.5 }, async ([job]) => {
    if (!job) return;
    const info = { queue, id: job.id, retryCount: job.retryCount, subscriptionId: subscription.id };
    await around(info, async () => {
      try {
        await deliver(options, subscription, job.data.eventId);
      } catch (error) {
        const last = job.retryCount >= SUBSCRIPTION_TRIES - 1;
        log[last ? "error" : "warn"](
          last ? "subscription failed, giving up" : "subscription failed, will retry",
          {
            subscription: subscription.id,
            eventId: job.data.eventId,
            try: job.retryCount + 1,
            error: String(error),
          },
        );
        throw error;
      }
    });
  });
  return { queue, id };
}

/** Runs one dispatch at a time; a call made meanwhile triggers one more pass when it ends. */
function serialDispatcher(run: () => Promise<number>, log: KitLogger) {
  let running: Promise<void> | undefined;
  let again = false;
  const loop = async () => {
    do {
      again = false;
      while ((await run()) === DISPATCH_BATCH) {
        // A full batch: there may be more.
      }
    } while (again);
  };
  return (): Promise<void> => {
    if (running) {
      again = true;
      return running;
    }
    running = loop()
      .catch((error: unknown) => log.error("event dispatch failed", { error: String(error) }))
      .finally(() => {
        running = undefined;
      });
    return running;
  };
}

async function listen(databaseUrl: string, onNotice: () => void, log: KitLogger) {
  let client: pg.Client | undefined;
  let stopped = false;
  const connect = async (): Promise<void> => {
    const next = new pg.Client({ connectionString: databaseUrl });
    next.on("notification", (message) => {
      if (message.channel === MODULE_EVENTS_CHANNEL) onNotice();
    });
    next.on("error", (error) => {
      log.warn("event listener lost its connection", { error: String(error) });
      client = undefined;
      if (!stopped) setTimeout(() => void connect().catch(() => undefined), 1_000);
    });
    await next.connect();
    await next.query(`listen ${MODULE_EVENTS_CHANNEL}`);
    client = next;
    // Events published while the listener was away.
    onNotice();
  };
  await connect();
  return async () => {
    stopped = true;
    await client?.end();
  };
}

/** Starts the subscribers of every enabled module in the worker (KO-007). */
export async function startSubscriptionWorker(
  options: SubscriptionWorkerOptions,
): Promise<SubscriptionWorker> {
  const { db, boss, catalog, log } = options;
  const workers = await Promise.all(
    catalog.subscriptions.map((subscription) => workOn(options, subscription)),
  );
  const dispatch = serialDispatcher(() => dispatchPendingEvents(db, boss, catalog), log);
  const stopListening = options.databaseUrl
    ? await listen(options.databaseUrl, () => void dispatch(), log)
    : undefined;
  const sweep = setInterval(() => void dispatch(), options.sweepIntervalMs ?? 5_000);
  await dispatch();
  return {
    dispatch,
    async stop() {
      clearInterval(sweep);
      await stopListening?.();
      await Promise.all(workers.map(({ queue, id }) => boss.offWork(queue, { id })));
    },
  };
}
