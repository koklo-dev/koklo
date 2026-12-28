import type { Translate } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { framingLine } from "../src/os/framing-tile.ts";

// The words are the module's catalog's; here, which message and which numbers.
const t: Translate = (key, params) => `${String(key)} ${JSON.stringify(params ?? {})}`;
const line = (frozen: number, total: number, state = "todo") =>
  framingLine(t, { frozen, total, deliverables: [{ state }] });

describe("the Framing tile's line (boards FinBureauCadrage, FinCadrageBureau)", () => {
  it("says nothing is started, none is frozen, some are, or all are", () => {
    expect(line(0, 7)).toBe("framing.tile.todo {}");
    expect(line(0, 7, "in_progress")).toBe("framing.tile.noneFrozen {}");
    expect(line(3, 6)).toBe('framing.tile.partial {"frozen":3,"total":6}');
    expect(line(6, 6)).toBe('framing.tile.all {"count":6}');
  });
});
