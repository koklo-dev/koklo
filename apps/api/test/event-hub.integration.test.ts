import {
  type EventNotice,
  MODULE_EVENTS_CHANNEL,
  NOTIFICATIONS_CHANNEL,
  type NotificationNotice,
} from "@koklo/events";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EventHub, type RelayedEvent } from "../src/event-hub.ts";
import { freshDatabase, TEST_URL } from "./helpers.ts";

let hub: EventHub;
let pool: pg.Pool;

beforeAll(async () => {
  ({ pool } = await freshDatabase());
  hub = new EventHub(TEST_URL);
  await hub.start();
});

afterAll(async () => {
  await hub.stop();
  await pool.end();
});

const notice = (projectId: string | null): EventNotice => ({
  type: "module.event",
  eventId: "e1",
  name: "idea.published",
  module: "idea",
  organizationId: "org",
  spaceId: null,
  projectId,
});

describe("EventHub (KO-007)", () => {
  it("relays module events to the streams following their project", async () => {
    const received: RelayedEvent[] = [];
    const unsubscribe = hub.subscribe("p1", (event) => received.push(event));
    for (const projectId of ["p1", "p2", null]) {
      await pool.query("select pg_notify($1, $2)", [
        MODULE_EVENTS_CHANNEL,
        JSON.stringify(notice(projectId)),
      ]);
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    unsubscribe();
    expect(received).toEqual([notice("p1")]);
  });

  it("relays a new notification to its person only (KO-011)", async () => {
    const received: NotificationNotice[] = [];
    const unsubscribe = hub.subscribePerson("awa", (event) => received.push(event));
    const told = (userId: string): NotificationNotice => ({
      type: "notification.created",
      notificationId: `n-${userId}`,
      userId,
      organizationId: "org",
    });
    for (const userId of ["awa", "marie"]) {
      await pool.query("select pg_notify($1, $2)", [
        NOTIFICATIONS_CHANNEL,
        JSON.stringify(told(userId)),
      ]);
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    unsubscribe();
    expect(received).toEqual([told("awa")]);
  });
});
