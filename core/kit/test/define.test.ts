import { describe, expect, expectTypeOf, it } from "vitest";
import {
  defineApp,
  defineConnector,
  defineJob,
  defineWebhook,
  defineWidget,
  WIDGET_SIZES,
  z,
} from "../src/index.ts";
import { fakeContext, operation } from "./helpers.ts";

const load = () => Promise.resolve({});

describe("define helpers", () => {
  it("defineApp marks a window with routes, a left sidebar and a client view", () => {
    const app = defineApp({
      id: "tickets",
      title: "tickets.app.title",
      icon: "view_kanban",
      permission: "tickets.read",
      routes: [{ path: "/sprints/$sprintId", load }],
      sidebar: [{ id: "sprints", label: "tickets.sidebar.sprints", icon: "list", route: "/" }],
      client: {
        title: "tickets.client.title",
        icon: "timeline",
        routes: [{ path: "/", load }],
        sidebar: [],
      },
    });
    expect(app.kind).toBe("app");
    expectTypeOf(app.id).toEqualTypeOf<"tickets">();
    expect(Object.isFrozen(app)).toBe(true);
  });

  it("defineWidget accepts small, medium and large sizes", () => {
    expect(WIDGET_SIZES).toEqual(["small", "medium", "large"]);
    const widget = defineWidget({
      id: "current-sprint",
      title: "tickets.widget.title",
      sizes: ["small", "large"],
      defaultSize: "small",
      permissions: ["tickets.read"],
      emptyState: {
        message: "tickets.widget.empty",
        action: { label: "tickets.widget.open", route: "/" },
      },
      load,
    });
    expect(widget.kind).toBe("widget");
    // @ts-expect-error: only small, medium and large exist
    defineWidget({ ...widget, sizes: ["huge"] });
  });

  it("defineJob types its input", async () => {
    const seen: string[] = [];
    const job = defineJob({
      id: "tickets.compare-screen",
      summary: "Compares a screen with its board.",
      input: z.object({ screen: z.string() }),
      retries: 3,
      run({ input }) {
        expectTypeOf(input).toEqualTypeOf<{ screen: string }>();
        seen.push(input.screen);
        return Promise.resolve();
      },
    });
    expect(job.kind).toBe("job");
    await job.run({ input: { screen: "FinTicketsSprint" }, ctx: fakeContext() });
    expect(seen).toEqual(["FinTicketsSprint"]);
  });

  it("defineConnector declares authentication, operations, webhooks and limits", async () => {
    const received: string[] = [];
    const push = defineWebhook({
      id: "push",
      summary: "A branch received commits.",
      payload: z.object({ ref: z.string() }),
      verify: "hmac-sha256",
      handle({ input }) {
        expectTypeOf(input).toEqualTypeOf<{ ref: string }>();
        received.push(input.ref);
        return Promise.resolve();
      },
    });
    const connector = defineConnector({
      id: "github",
      name: "GitHub",
      auth: { type: "apiKey", fields: [{ name: "token", label: "github.token", secret: true }] },
      permissions: ["github.read"],
      operations: [operation("github.listRepositories", "github.read")],
      webhooks: [push],
      limits: { requestsPerMinute: 60, concurrency: 2, retries: 3 },
    });
    expect(connector.kind).toBe("connector");
    await connector.webhooks[0].handle({ input: { ref: "main" }, ctx: fakeContext() });
    expect(received).toEqual(["main"]);
  });
});
