import type { KokloConversation } from "@koklo/contract";
import { describe, expect, it } from "vitest";
import { groupConversations } from "./groups.ts";

const at = (updatedAt: string): KokloConversation => ({
  id: crypto.randomUUID(),
  title: updatedAt,
  context: null,
  updatedAt,
});

describe("the conversation groups (KO-206)", () => {
  const now = new Date("2026-03-04T12:00:00Z");

  it("groups by the person's own calendar day: today, yesterday, this week, earlier", () => {
    const groups = groupConversations(
      [
        at("2026-03-04T08:00:00Z"),
        at("2026-03-03T23:00:00Z"),
        at("2026-03-01T10:00:00Z"),
        at("2026-02-20T10:00:00Z"),
      ],
      now,
      "UTC",
    );
    expect(groups.map((group) => [group.key, group.conversations.length])).toEqual([
      ["today", 1],
      ["yesterday", 1],
      ["week", 1],
      ["earlier", 1],
    ]);
  });

  it("reads the day in the person's time zone, not in UTC", () => {
    // At 23:00 UTC it is already the next day in Auckland: a conversation of 05:00 UTC is yesterday's there.
    const late = new Date("2026-03-04T23:00:00Z");
    const conversation = at("2026-03-04T05:00:00Z");
    expect(groupConversations([conversation], late, "UTC")[0]?.key).toBe("today");
    expect(groupConversations([conversation], late, "Pacific/Auckland")[0]?.key).toBe("yesterday");
  });

  it("leaves out an empty group and keeps the order it was given", () => {
    const groups = groupConversations(
      [at("2026-03-04T11:00:00Z"), at("2026-03-04T09:00:00Z")],
      now,
      "UTC",
    );
    expect(groups.map((group) => group.key)).toEqual(["today"]);
    expect(groups[0]?.conversations.map((entry) => entry.title)).toEqual([
      "2026-03-04T11:00:00Z",
      "2026-03-04T09:00:00Z",
    ]);
  });
});
