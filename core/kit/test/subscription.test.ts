import { describe, expect, expectTypeOf, it } from "vitest";
import {
  activityMessageOf,
  defineOperation,
  defineSubscription,
  type EmittedEvent,
  manifestIssues,
  type OperationContext,
  validateModules,
  z,
} from "../src/index.ts";
import { moduleOf } from "./helpers.ts";

const published = { "idea.published": z.object({ ideaId: z.string() }) };

const notifyOwner = defineSubscription({
  id: "tickets.open-backlog",
  event: "idea.published",
  summary: "Opens the backlog when an idea is published.",
  async run({ event, ctx }) {
    expectTypeOf(event).toEqualTypeOf<EmittedEvent>();
    expectTypeOf(ctx).toEqualTypeOf<OperationContext>();
  },
});

const publishIdea = defineOperation({
  id: "idea.publish",
  summary: "Publishes the idea.",
  permission: "idea.write",
  input: z.object({ title: z.string() }),
  output: z.object({ version: z.string() }),
  effect: "write",
  run: () => Promise.resolve({ version: "0.1.0" }),
  log: ({ input, output }) => ({
    key: "idea.log.published",
    params: { title: input.title, version: output.version },
  }),
});

describe("defineSubscription", () => {
  it("marks and freezes a subscription", () => {
    expectTypeOf(notifyOwner.id).toEqualTypeOf<"tickets.open-backlog">();
    expect(notifyOwner.kind).toBe("subscription");
    expect(Object.isFrozen(notifyOwner)).toBe(true);
  });

  it("accepts a subscription to an event another installed module declares", () => {
    const idea = moduleOf("idea", { events: published, operations: [publishIdea] });
    const tickets = moduleOf("tickets", { subscriptions: [notifyOwner] });
    expect(validateModules([idea, tickets]).modules).toHaveLength(2);
  });

  it("refuses a subscription to an event nobody declares", () => {
    const tickets = moduleOf("tickets", { subscriptions: [notifyOwner] });
    expect(manifestIssues([tickets])).toEqual([
      "Subscription tickets.open-backlog listens to idea.published, which no installed module declares.",
    ]);
  });

  it("lets an optional subscription wait for a module not installed, never for an undeclared event (KO-1010)", () => {
    const optional = defineSubscription({ ...notifyOwner, optional: true });
    expect(manifestIssues([moduleOf("tickets", { subscriptions: [optional] })])).toEqual([]);
    const idea = moduleOf("idea", { events: {} });
    expect(manifestIssues([idea, moduleOf("tickets", { subscriptions: [optional] })])).toEqual([
      "Subscription tickets.open-backlog listens to idea.published, which no installed module declares.",
    ]);
  });

  it("names subscriptions module.kebab-name, once each", () => {
    const idea = moduleOf("idea", { events: published });
    const bad = defineSubscription({ ...notifyOwner, id: "tickets.openBacklog" });
    const tickets = moduleOf("tickets", { subscriptions: [bad, bad, notifyOwner] });
    expect(manifestIssues([idea, tickets])).toEqual([
      "Subscription tickets.openBacklog must be tickets.<kebab-name>, e.g. tickets.close-on-signature.",
      "Subscription tickets.openBacklog must be tickets.<kebab-name>, e.g. tickets.close-on-signature.",
      "Module tickets declares subscription tickets.openBacklog more than once.",
    ]);
  });
});

describe("activity log message", () => {
  it("is given by the module from the input and the output", () => {
    expect(publishIdea.log?.({ input: { title: "Koklo" }, output: { version: "0.1.0" } })).toEqual({
      key: "idea.log.published",
      params: { title: "Koklo", version: "0.1.0" },
    });
  });

  it("is required for every operation that changes data", () => {
    const { log: _log, ...unlogged } = publishIdea;
    const idea = moduleOf("idea", { operations: [{ ...unlogged }] });
    expect(manifestIssues([idea])).toEqual([
      "Operation idea.publish changes data: it must give its activity log message with log({ input, output }).",
    ]);
  });
});

describe("activityMessageOf", () => {
  it("falls back to the generic message of the module", () => {
    const { log: _log, ...unlogged } = publishIdea;
    const operation = defineOperation(unlogged);
    expect(activityMessageOf(operation, { title: "x" }, { version: "1" })).toEqual({
      key: "kit.message.missing",
      params: { module: "idea" },
    });
  });
});
