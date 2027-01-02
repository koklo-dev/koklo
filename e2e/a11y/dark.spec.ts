import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { DEMO_STATES, openBoardState } from "../screens/demo-states.ts";
import { type BoardEntry, loadIndex, type Variant } from "../screens/screens-index.ts";

/**
 * The dark theme of the states no board draws (KO-811): each team state of the Design and Mockups apps has its `…Dark`
 * twin, and Marie's pages theirs (`…-dark`); axe audits them as `axe.spec.ts` audits the boards (WCAG 2.2 A and AA, a
 * serious or critical violation fails). A state a board already shows is left to `axe.spec.ts`. Marie's screen page is
 * audited on a phone too. KO-1312 adds the engine's deliverables: the Data, Technical and Architecture windows in the dark
 * theme and on a phone, and Marie's pages of the Data and the Technical. KO-913 adds sprint 9: every screen of the
 * Tickets and Agents apps in the dark theme and on a phone, and Marie's Avancement. KO-1013 adds sprint 10: every screen
 * of the Acceptance app, the project's desktop at the acceptance, and Marie's trials, her report and her desktop while she
 * plays them.
 *
 * `KOKLO_STATE=mockupsRelireDark` runs one state.
 */

const only = process.env.KOKLO_STATE?.split(",").filter(Boolean) ?? [];
const FAILING = new Set(["serious", "critical"]);
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const onBoards = new Set(Object.values(loadIndex().boards).map((entry) => entry.demoState));

const states = Object.keys(DEMO_STATES).filter(
  (name) =>
    /^(design|mockups|client-screen|data|technical|architecture|client-data|client-technical|tickets|agents|client-progress|acceptance|client-trial|client-report|client-desktop-trials)/.test(
      name,
    ) &&
    /(Dark|-dark)$/.test(name) &&
    !onBoards.has(name) &&
    (only.length === 0 || only.includes(name)),
);

/**
 * Marie's screen page on a phone (KO-811): her window's sidebar as a strip above the page, the supports stacked. The
 * deliverables' window (the section picker above the page) and her summary pages on a phone (KO-1312). The Tickets
 * and Agents apps (one column of the sprint with its picker, the comparison's frames one under the other) and Marie's
 * Avancement on a phone (KO-913). The agents' rights stay out until KO-1313: on a phone their window's body scrolls with
 * nothing in it to focus. The Acceptance app, its desktop and Marie's trials, her dialogs and her report (KO-1013).
 */
const PHONE = [
  "client-screen",
  "client-screen-dark",
  "client-screen-pinning",
  "dataTables",
  "dataTable",
  "technicalOperation",
  "architectureSchema",
  "client-data",
  "client-technical",
  "ticketsDecoupage",
  "ticketsSprints",
  "ticketsSprint",
  "ticketsTicket",
  "ticketsPullRequest",
  "ticketsComparer",
  "ticketsAgents",
  "agentsList",
  "agentsFiche",
  "agentsActions",
  "agentsConnect",
  "agentsAuthorize",
  "client-progress",
  "client-progress-group",
  "client-progress-feature",
  "acceptanceProposal",
  "acceptanceCampaign",
  "acceptanceReady",
  "acceptanceGroup",
  "acceptanceFeature",
  "acceptanceTrial",
  "acceptanceReturns",
  "acceptanceClassify",
  "acceptanceNotes",
  "acceptanceReport",
  "acceptanceSigned",
  "acceptanceDesk",
  "client-desktop-trials",
  "client-trials",
  "client-trials-group",
  "client-trial",
  "client-trial-answer",
  "client-trial-return",
  "client-trials-done",
  "client-report-sign",
  "client-report-signed",
];

const audits: [string, Variant][] = [
  ...states.map((state): [string, Variant] => [state, "dark"]),
  ...PHONE.filter((state) => only.length === 0 || only.includes(state)).map(
    (state): [string, Variant] => [state, "phone"],
  ),
];

for (const [state, variant] of audits) {
  test(`${state} (${variant}) has no serious accessibility violation`, async ({ page }, info) => {
    const entry: BoardEntry = {
      title: state,
      module: "e2e",
      tickets: ["KO-811"],
      variants: [variant],
      demoState: state,
      status: "pending",
      tolerance: 0,
    };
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
