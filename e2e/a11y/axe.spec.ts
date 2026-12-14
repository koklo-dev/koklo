import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openBoardState } from "../screens/demo-states.ts";
import { loadIndex } from "../screens/screens-index.ts";

/**
 * Accessibility of every board state of KO-014 (KO-025): each screen opened as its board shows it is audited by axe
 * against WCAG 2.2 A and AA. A serious or critical violation fails; minor and moderate ones are reported.
 *
 * `KOKLO_BOARD=FinBarres` runs one board, as for the comparison.
 */

const only = process.env.KOKLO_BOARD?.split(",").filter(Boolean) ?? [];
const FAILING = new Set(["serious", "critical"]);
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

for (const [board, entry] of Object.entries(loadIndex().boards)) {
  if (only.length > 0 && !only.includes(board)) continue;
  if (!entry.demoState) continue;
  for (const variant of entry.variants) {
    test(`${board}.${variant} has no serious accessibility violation`, async ({ page }, info) => {
      await openBoardState(page, entry, variant);
      const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      const lines = violations.map(
        (violation) =>
          `${violation.impact} ${violation.id}: ${violation.help}\n${violation.nodes
            .map((node) => `    ${node.target.join(" ")}`)
            .join("\n")}`,
      );
      for (const line of lines) info.annotations.push({ type: "axe", description: line });
      expect(
        violations
          .filter((violation) => FAILING.has(violation.impact ?? ""))
          .map((violation) => lines[violations.indexOf(violation)]),
      ).toEqual([]);
    });
  }
}
