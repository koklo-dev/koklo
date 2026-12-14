import type { Executor } from "@koklo/db";
import type { EmittedEvent } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { subscriptionContext } from "../src/subscription-context.ts";

const event: EmittedEvent = {
  id: "event-1",
  name: "idea.published",
  payload: {},
  organizationId: "org",
  spaceId: "space-1",
  projectId: null,
  actor: { kind: "person", userId: "u-awa" },
  door: "screen",
  occurredAt: new Date(),
};

describe("a subscriber's context", () => {
  it("acts as the platform in the event's organization and space, with the scoped database (KO-008)", () => {
    const ctx = subscriptionContext({} as Executor, event);
    expect(ctx.actor).toEqual({ kind: "system" });
    expect(ctx).toMatchObject({ organizationId: "org", spaceId: "space-1", projectId: null });
    expect(typeof ctx.db.select).toBe("function");
    expect(typeof ctx.db.unscoped().insert).toBe("function");
  });

  it("refuses the ports subscribers cannot use yet", async () => {
    const ctx = subscriptionContext({} as Executor, event);
    await expect(ctx.call("idea.read", {})).rejects.toThrow("ctx.call is not available");
    await expect(ctx.jobs.enqueue("idea.job", {})).rejects.toThrow("not available");
    await expect(ctx.storage.get("key")).rejects.toThrow("ctx.storage");
    await expect(ctx.vault.read("key")).rejects.toThrow("ctx.vault");
    await expect(
      ctx.mail.send({ to: { email: "a@b.c" }, subject: { key: "a" }, body: { key: "b" } }),
    ).rejects.toThrow("ctx.mail");
  });
});
