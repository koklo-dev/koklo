import { type Executor, organizations, users } from "@koklo/db";
import type { EmittedEvent } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import {
  loadSubscriptionContext,
  subscriberPreferences,
  subscriptionContext,
} from "../src/subscription-context.ts";

const english = { locale: "en", timeZone: "UTC" };

/** Answers `select().from(table).where()` with the given rows per table. */
function fakeDb(rows: { person?: object; organization?: object }): Executor {
  const select = () => ({
    from: (table: unknown) => ({
      where: () => {
        const row =
          table === users ? rows.person : table === organizations ? rows.organization : undefined;
        return Promise.resolve(row ? [row] : []);
      },
    }),
  });
  return { select } as unknown as Executor;
}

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
    const ctx = subscriptionContext({} as Executor, event, english);
    expect(ctx.actor).toEqual({ kind: "system" });
    expect(ctx).toMatchObject({ organizationId: "org", spaceId: "space-1", projectId: null });
    expect(typeof ctx.db.select).toBe("function");
    expect(typeof ctx.db.unscoped().insert).toBe("function");
  });

  it("refuses the ports subscribers cannot use yet", async () => {
    const ctx = subscriptionContext({} as Executor, event, english);
    await expect(ctx.call("idea.read", {})).rejects.toThrow("ctx.call is not available");
    await expect(ctx.jobs.enqueue("idea.job", {})).rejects.toThrow("not available");
    await expect(ctx.storage.get("key")).rejects.toThrow("ctx.storage");
    await expect(ctx.vault.read("key")).rejects.toThrow("ctx.vault");
    await expect(
      ctx.mail.send({
        to: { email: "a@b.c" },
        content: { template: "notice", subject: { key: "a" }, body: { key: "b" } },
      }),
    ).rejects.toThrow("ctx.mail");
  });

  it("renders in the language and time zone of the person who acted, then her organization's (KO-023)", async () => {
    const awa = { locale: "fr-FR", formatRegion: null, timeZone: "Africa/Lome" };
    const salon = { defaultLocale: "fr-FR", defaultTimeZone: "Europe/Paris" };
    expect(
      await subscriberPreferences(fakeDb({ person: awa, organization: salon }), event),
    ).toEqual({ locale: "fr-FR", timeZone: "Africa/Lome" });
    const unset = { locale: null, formatRegion: null, timeZone: null };
    const platform: EmittedEvent = { ...event, actor: { kind: "system" } };
    expect(
      await subscriberPreferences(fakeDb({ person: unset, organization: salon }), event),
    ).toEqual({ locale: "fr-FR", timeZone: "Europe/Paris" });
    expect(await subscriberPreferences(fakeDb({ organization: salon }), platform)).toEqual({
      locale: "fr-FR",
      timeZone: "Europe/Paris",
    });
    expect(await subscriberPreferences(fakeDb({}), platform)).toEqual(english);

    const ctx = await loadSubscriptionContext(fakeDb({ person: awa }), event);
    expect(ctx).toMatchObject({ locale: "fr-FR", timeZone: "Africa/Lome" });
    expect(ctx.format.dateTime("2026-03-03T13:00:00Z")).toBe("3 mars 2026 à 13:00");
    expect(ctx.t("kit.actor.platform")).not.toBe("kit.actor.platform");
  });
});
