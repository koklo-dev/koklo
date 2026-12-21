import { describe, expect, it } from "vitest";
import { isNew } from "./org-data-source.ts";
import { organizationModule } from "./org-modules.ts";

/** The first desktop of someone who has just joined (KO-303, FinArriveeLea). */

const DAY = 86_400_000;
const NOW = new Date("2026-02-10T10:00:00Z");
const joined = (days: number) =>
  ({
    id: "o",
    name: "Atelier Lumière",
    slug: "atelier-lumiere",
    role: "designer",
    joinedAt: new Date(NOW.getTime() - days * DAY).toISOString(),
  }) as never;

describe("isNew", () => {
  it("welcomes an agency member for her first week", () => {
    expect(isNew(joined(1), false, false, NOW)).toBe(true);
    expect(isNew(joined(8), false, false, NOW)).toBe(false);
  });

  it("never welcomes someone who manages the organization or a client", () => {
    expect(isNew(joined(1), true, false, NOW)).toBe(false);
    expect(isNew(joined(1), false, true, NOW)).toBe(false);
    expect(isNew(undefined, false, false, NOW)).toBe(false);
  });
});

describe("organizationModule", () => {
  const ids = (module: ReturnType<typeof organizationModule>) =>
    (module.widgets ?? []).map((widget) => widget.id);

  it("gives a new member the welcome card and her agents, not the usage card", () => {
    expect(ids(organizationModule("welcome", false))).toEqual(["welcome", "team", "yourAgents"]);
  });

  it("keeps the usage card for those who manage", () => {
    expect(ids(organizationModule("busy", true))).toEqual(["decide", "team", "usage"]);
  });
});
