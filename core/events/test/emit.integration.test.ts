import { coreActivity, coreEvents, type Database } from "@koklo/db";
import { defineOperation } from "@koklo/kit";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  type EventNotice,
  eventCatalogOf,
  MODULE_EVENTS_CHANNEL,
  performOperation,
} from "../src/index.ts";
import {
  contextFor,
  freshDatabase,
  ideaModule,
  publishIdea,
  readIdea,
  type Seed,
  seed,
  TEST_URL,
} from "./helpers.ts";

let db: Database;
let pool: pg.Pool;
let at: Seed;
let listener: pg.Client;
const notices: EventNotice[] = [];
const runtime = () => ({ db, catalog: eventCatalogOf([ideaModule]) });

beforeAll(async () => {
  ({ db, pool } = await freshDatabase());
  at = await seed(db);
  listener = new pg.Client({ connectionString: TEST_URL });
  await listener.connect();
  listener.on("notification", (message) => {
    if (message.channel === MODULE_EVENTS_CHANNEL && message.payload) {
      notices.push(JSON.parse(message.payload) as EventNotice);
    }
  });
  await listener.query(`listen ${MODULE_EVENTS_CHANNEL}`);
});

afterAll(async () => {
  await listener.end();
  await pool.end();
});

beforeEach(async () => {
  await db.delete(coreEvents);
  await db.delete(coreActivity);
  notices.length = 0;
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 200));

describe("acceptance criteria (KO-007)", () => {
  it("publishes no event when the operation fails after emit (transaction rolled back)", async () => {
    await expect(
      performOperation(runtime(), {
        operation: publishIdea,
        input: { title: "Koklo", fail: true },
        door: "screen",
        contextFor: contextFor(at),
      }),
    ).rejects.toThrow("publishing failed");
    await settle();
    expect(await db.select().from(coreEvents)).toEqual([]);
    expect(await db.select().from(coreActivity)).toEqual([]);
    expect(notices).toEqual([]);
  });
});

describe("performOperation", () => {
  it("writes the event, notifies once committed and logs who, door, what, when and version", async () => {
    const output = await performOperation(runtime(), {
      operation: publishIdea,
      input: { title: "Koklo" },
      door: "agent",
      version: "0.1.0",
      contextFor: contextFor(at),
    });
    expect(output).toEqual({ version: "0.1.0" });

    const [event] = await db.select().from(coreEvents);
    expect(event).toMatchObject({
      name: "idea.published",
      payload: { title: "Koklo", version: "0.1.0" },
      organizationId: at.organizationId,
      spaceId: at.spaceId,
      projectId: at.projectId,
      actorKind: "agent",
      userId: at.userId,
      actorId: "claude-code",
      door: "agent",
      dispatchedAt: null,
    });

    const [entry] = await db.select().from(coreActivity);
    expect(entry).toMatchObject({
      operationId: "idea.publish",
      messageKey: "idea.log.published",
      messageParams: { title: "Koklo", version: "0.1.0" },
      actorKind: "agent",
      userId: at.userId,
      door: "agent",
      version: "0.1.0",
      projectId: at.projectId,
    });
    expect(entry?.occurredAt).toBeInstanceOf(Date);

    await settle();
    expect(notices).toEqual([
      {
        type: "module.event",
        eventId: event?.id,
        name: "idea.published",
        module: "idea",
        organizationId: at.organizationId,
        spaceId: at.spaceId,
        projectId: at.projectId,
      },
    ]);
  });
});

describe("emit refuses", () => {
  it("refuses a payload that does not match the declared schema, and keeps nothing", async () => {
    const publishBroken = defineOperation({
      ...publishIdea,
      id: "idea.publishBroken",
      run: async ({ ctx }) => {
        await ctx.emit("idea.published", { title: 42 });
        return { version: "0.1.0" };
      },
    });
    await expect(
      performOperation(runtime(), {
        operation: publishBroken,
        input: { title: "Koklo" },
        door: "screen",
        contextFor: contextFor(at),
      }),
    ).rejects.toThrow();
    expect(await db.select().from(coreEvents)).toEqual([]);
    expect(await db.select().from(coreActivity)).toEqual([]);
  });

  it("refuses an event of another module", async () => {
    const publishOther = defineOperation({
      ...publishIdea,
      id: "idea.publishOther",
      run: async ({ ctx }) => {
        await ctx.emit("tickets.moved", {});
        return { version: "0.1.0" };
      },
    });
    await expect(
      performOperation(runtime(), {
        operation: publishOther,
        input: { title: "Koklo" },
        door: "screen",
        contextFor: contextFor(at),
      }),
    ).rejects.toThrow("Module idea cannot emit tickets.moved");
  });

  it("refuses an event the module does not declare", async () => {
    await expect(
      performOperation(
        { db, catalog: eventCatalogOf([]) },
        {
          operation: publishIdea,
          input: { title: "Koklo" },
          door: "mcp",
          contextFor: contextFor(at),
        },
      ),
    ).rejects.toThrow("Event idea.published is not declared");
    expect(await db.select().from(coreActivity)).toEqual([]);
  });
});

describe("reads", () => {
  it("logs nothing for a read, and a read cannot emit", async () => {
    const call = { operation: readIdea, door: "screen" as const, contextFor: contextFor(at) };
    expect(await performOperation(runtime(), { ...call, input: {} })).toEqual({ title: "Koklo" });
    await expect(performOperation(runtime(), { ...call, input: { emit: true } })).rejects.toThrow(
      "A read operation cannot emit idea.published.",
    );
    expect(await db.select().from(coreActivity)).toEqual([]);
    expect(await db.select().from(coreEvents)).toEqual([]);
  });
});
