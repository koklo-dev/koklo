import { WindowSidebarSection } from "@koklo/shell";
import type { OverviewRead } from "../../operations/overview.ts";
import {
  CAMPAIGN_ROUTE,
  groupRoute,
  type Messages,
  NOTES_ROUTE,
  type Page,
  PROPOSAL_ROUTE,
  RETURNS_ROUTE,
} from "./acceptance-screen.tsx";

/**
 * The sidebar (boards FinRecette, FinRecettePret): `Campagne R-1` with `Vue d’ensemble` and one line per group with its
 * checks passed out of all, then `Pour finir`: `Retours` with those open, `Notes de version`, `Procès-verbal` with where
 * it stands. Before a campaign exists, only `Campagne proposée`. A group's line opens its checks (KO-1004); the returns,
 * `Retours` opens the returns (KO-1007), `Notes de version` the release notes (KO-1008); the report opens its page with
 * KO-1009: until then it is shown, not clickable.
 */
export function AcceptanceSidebar({
  data,
  page,
  groupShown,
  onNavigate,
  m,
}: {
  data: OverviewRead;
  page: Page;
  /** The group of the page shown: a group's checks (a feature's page names its group once read). */
  groupShown: string | null;
  onNavigate(path: string): void;
  m: Messages;
}) {
  const campaign = data.campaign;
  if (!campaign) {
    return (
      <WindowSidebarSection
        label={m["acceptance.sidebar.proposal"]()}
        hideLabel
        entries={[
          {
            id: "proposal",
            label: m["acceptance.sidebar.proposal"](),
            icon: "auto_awesome",
            current: page === "proposal",
            onSelect: () => onNavigate(PROPOSAL_ROUTE),
          },
        ]}
      />
    );
  }
  const later = () => undefined;
  return (
    <>
      <WindowSidebarSection
        label={m["acceptance.sidebar.campaign"]({ key: campaign.key })}
        entries={[
          {
            id: "overview",
            label: m["acceptance.sidebar.overview"](),
            icon: "dashboard",
            current: page === "campaign",
            onSelect: () => onNavigate(CAMPAIGN_ROUTE),
            children: data.groups.map((group) => ({
              id: `group-${group.id}`,
              label: group.title,
              count: m["acceptance.sidebar.groupCount"]({
                passed: group.passed,
                total: group.total,
              }),
              current: groupShown === group.id,
              onSelect: () => onNavigate(groupRoute(group.id)),
            })),
          },
        ]}
      />
      <WindowSidebarSection
        label={m["acceptance.sidebar.finish"]()}
        entries={[
          {
            id: "returns",
            label: m["acceptance.sidebar.returns"](),
            icon: "feedback",
            // No count once none is open (board FinRecettePret).
            ...(data.returns.open > 0
              ? { count: m["acceptance.sidebar.openReturns"]({ count: data.returns.open }) }
              : {}),
            current:
              page === "returns" ||
              (typeof page === "object" &&
                ("return" in page || ("trial" in page && page.fromReturns === true))),
            onSelect: () => onNavigate(RETURNS_ROUTE),
          },
          {
            id: "notes",
            label: m["acceptance.sidebar.notes"](),
            icon: "description",
            current: page === "notes",
            onSelect: () => onNavigate(NOTES_ROUTE),
          },
          {
            id: "report",
            label: m["acceptance.sidebar.report"](),
            icon: "signature",
            count: m["acceptance.sidebar.reportState"]({ state: data.report }),
            disabled: true,
            onSelect: later,
          },
        ]}
      />
    </>
  );
}
