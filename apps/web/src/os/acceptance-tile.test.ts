import type { Translate } from "@koklo/kit";
import { describe, expect, it } from "vitest";
import { acceptanceLines } from "./acceptance-tile.ts";

/** The module's words are its own catalog's: the host only names their keys and parameters. */
const t = ((key: string, params?: Record<string, unknown>) =>
  `${key} ${JSON.stringify(params ?? {})}`) as Translate;

describe("the tiles' lines at the acceptance (KO-1012, board FinBureauRecette)", () => {
  it("say the checks passed and the blocking defects open", () => {
    expect(
      acceptanceLines(t, {
        campaign: { key: "R-1" },
        totals: { passed: 90, total: 96 },
        returns: { blocking: 1 },
      }),
    ).toEqual({
      acceptance: { line: 'acceptance.tile.checks {"passed":90,"total":96}' },
      tickets: { line: 'acceptance.tile.defects {"count":1}' },
    });
  });

  it("say nothing of the tickets without a blocking defect, nor anything before a campaign", () => {
    expect(
      acceptanceLines(t, {
        campaign: { key: "R-1" },
        totals: { passed: 96, total: 96 },
        returns: { blocking: 0 },
      }),
    ).toEqual({ acceptance: { line: 'acceptance.tile.checks {"passed":96,"total":96}' } });
    expect(
      acceptanceLines(t, {
        campaign: null,
        totals: { passed: 0, total: 0 },
        returns: { blocking: 0 },
      }),
    ).toEqual({});
    expect(acceptanceLines(t, undefined)).toEqual({});
  });
});
