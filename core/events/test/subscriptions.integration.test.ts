import { coreEvents, type Database } from "@koklo/db";
import { defineModule, defineSubscription, type EmittedEvent, z } from "@koklo/kit";
import type pg from "pg";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  deliveryId,
  dispatchPendingEvents,
  eventCatalogOf,
  performOperation,
  SUBSCRIPTION_TRIES,
  type SubscriptionWorker,
  startSubscriptionWorker,
  subscriptionQueue,
} from "../src/index.ts";
import {
  contextFor,
  eventually,
  freshDatabase,
  ideaModule,
  publishIdea,
  type Seed,
  seed,
  TEST_URL,
} from "./helpers.ts";

let db: Database;
let pool: pg.Pool;
let at: Seed;
let boss: PgBoss;
let worker: SubscriptionWorker;

const crashes: string[] = [];
const received: EmittedEvent[] = [];

const crashing = defineSubscription({
  id: "tickets.open-backlog",
  event: "idea.published",
  summary: "Always crashes.",
  run: async ({ event }) => {
    crashes.push(event.id);
    throw new Error("backlog unavailable");
  },
});

const recording = defineSubscription({
  id: "notes.remember-idea",
  event: "idea.published",
  summary: "Records the event.",
  run: async ({ event, ctx }) => {
    expect(ctx.actor).toEqual({ kind: "system" });
    received.push(event);
  },
});

const modules = [
  ideaModule,
  defineModule({
    ...ideaModule,
    id: "tickets",
    operations: [],
    events: {},
    permissions: [],
    subscriptions: [crashing],
  }),
  defineModule({
    ...ideaModule,
    id: "notes",
    operations: [],
    events: {},
    permissions: [],
    subscriptions: [recording],
  }),
];
const catalog = eventCatalogOf(modules);
const noop = () => undefined;

beforeAll(async () => {
  ({ db, pool } = await freshDatabase());
  at = await seed(db);
  boss = new PgBoss(TEST_URL);
  boss.on("error", noop);
  await boss.start();
  worker = await startSubscriptionWorker({
    db,
    boss,
    catalog,
    contextFor: (tx, event) =>
      contextFor(at, { actor: { kind: "system" }, projectId: event.projectId })(tx),
    log: { debug: noop, info: noop, warn: noop, error: noop },
    retryDelaySeconds: 0,
    databaseUrl: TEST_URL,
  });
});

afterAll(async () => {
  await worker.stop();
  await boss.stop({ graceful: false });
  await pool.end();
});

describe("acceptance criteria (KO-007)", () => {
  it("replays a crashing subscriber 5 times, then marks it failed, without blocking the others", async () => {
    await performOperation(
      { db, catalog },
      {
        operation: publishIdea,
        input: { title: "Koklo" },
        door: "screen",
        contextFor: contextFor(at),
      },
    );
    const [event] = await db.select().from(coreEvents);
    if (!event) throw new Error("no event");

    // The other subscriber runs right away, while the crashing one is still being retried.
    const delivered = await eventually(async () => received[0]);
    expect(delivered).toMatchObject({
      id: event.id,
      name: "idea.published",
      payload: { title: "Koklo", version: "0.1.0" },
      actor: { kind: "agent", userId: at.userId, agentId: "claude-code" },
      door: "screen",
      projectId: at.projectId,
    });

    const failed = await eventually(async () => {
      const job = await boss.getJobById(
        subscriptionQueue(crashing.id),
        deliveryId(event.id, crashing.id),
      );
      return job?.state === "failed" ? job : undefined;
    });
    expect(failed.retryCount).toBe(SUBSCRIPTION_TRIES - 1);
    expect(crashes).toEqual(Array(SUBSCRIPTION_TRIES).fill(event.id));
    expect(received).toHaveLength(1);
    const done = await boss.getJobById(
      subscriptionQueue(recording.id),
      deliveryId(event.id, recording.id),
    );
    expect(done?.state).toBe("completed");
  });
});

describe("dispatch", () => {
  it("marks dispatched events and never hands an event twice to a subscriber", async () => {
    await eventually(async () => {
      const [row] = await db.select().from(coreEvents);
      return row?.dispatchedAt ?? undefined;
    });
    await db.update(coreEvents).set({ dispatchedAt: null });
    expect(await dispatchPendingEvents(db, boss, catalog)).toBe(1);
    expect(await dispatchPendingEvents(db, boss, catalog)).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(received).toHaveLength(1);
  });

  it("derives a stable uuid per event and subscriber", () => {
    const id = deliveryId("e1", "notes.remember-idea");
    expect(id).toBe(deliveryId("e1", "notes.remember-idea"));
    expect(id).not.toBe(deliveryId("e1", "tickets.open-backlog"));
    expect(z.uuid().safeParse(id).success).toBe(true);
  });
});
