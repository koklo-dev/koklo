import type { MonthlyUsage, TeamSummary } from "@koklo/contract";
import type { ShellProjects } from "@koklo/shell";
import { useMemo } from "react";
import type { WebMessages } from "../lib/i18n.tsx";
import type { OrgData, OrgDecision } from "../os/org/org-data.tsx";

/**
 * The organization's desktop on /dev/shell (`?view=org`, boards FinOrg*): the widgets read the boards' data instead of
 * the API. `?day=first` is the first day, when the organization has no project yet (FinOrgPremierJour). Development only.
 */
const person = (id: string, name: string, role: TeamSummary["people"][number]["role"]) => ({
  id,
  name,
  role,
});

const FIRST_DAY_TEAM: TeamSummary = {
  count: 1,
  people: [person("awa", "Awa Diallo", "owner")],
  clients: [],
  clientCount: 0,
};

const BUSY_TEAM: TeamSummary = {
  count: 4,
  people: [
    person("awa", "Awa Diallo", "owner"),
    person("moussa", "Moussa Keita", "dev"),
    person("karim", "Karim Haddad", "admin"),
    person("lea", "Léa Martin", "designer"),
  ],
  clients: [person("marie", "Marie Lefèvre", "client")],
  clientCount: 1,
};

const usageOf = (tokens: number, extra: Partial<MonthlyUsage>): MonthlyUsage => ({
  month: "2026-02",
  tokens,
  inputTokens: Math.round(tokens * 0.8),
  outputTokens: Math.round(tokens * 0.2),
  calls: tokens === 0 ? 0 : 412,
  costMicroUsd: tokens === 0 ? 0 : 3_400_000,
  capMicroUsd: null,
  keyProvider: "anthropic",
  plannedTokens: null,
  leadingProject: null,
  ...extra,
});

const BUSY_USAGE = usageOf(1_200_000, {
  plannedTokens: 5_000_000,
  leadingProject: { name: "Portail de réservation", share: 62 },
});

/** The monograms' colours are the boards': Portail, Application, Site. */
export function demoOrgProjects(m: WebMessages, first: boolean): ShellProjects {
  return {
    items: first
      ? []
      : [
          {
            id: "portail",
            name: m["web.devShell.crumb.project"](),
            detail: m["web.devShell.org.project.portal"](),
            color: "#5b3fd9",
          },
          {
            id: "fidelite",
            name: m["web.devShell.org.project.loyalty"](),
            detail: m["web.devShell.org.project.loyaltyDetail"](),
            color: "#0e7490",
          },
          {
            id: "vitrine",
            name: m["web.devShell.org.project.showcase"](),
            detail: m["web.devShell.org.project.showcaseDetail"](),
            color: "#b45309",
          },
        ],
    onOpen: () => undefined,
    onNew: () => undefined,
  };
}

function demoDecisions(m: WebMessages): OrgDecision[] {
  return [
    {
      id: "pr",
      icon: "confirmation_number",
      title: m["web.devShell.org.decide.pullRequest"](),
      detail: m["web.devShell.org.decide.pullRequestWhere"](),
      app: "tickets",
    },
    {
      id: "idea",
      icon: "lightbulb",
      title: m["web.devShell.org.decide.idea"](),
      detail: m["web.devShell.org.decide.ideaWhere"](),
      app: "idea",
    },
    {
      id: "github-token",
      icon: "key_off",
      title: m["web.org.decide.githubTitle"](),
      detail: m["web.org.decide.githubDetail"]({ when: "morning", date: "" }),
      app: "settings",
      path: "/github",
    },
  ];
}

/** What the organization's widgets show on the boards: three projects to decide on, or the first day. */
export function useDemoOrgData(m: WebMessages, first: boolean): OrgData {
  return useMemo(
    () => ({
      organization: { name: "Atelier Lumière", address: "koklo.app/atelier-lumiere" },
      canManage: true,
      hasAiKey: true,
      projectCount: first ? 0 : 3,
      team: first ? FIRST_DAY_TEAM : BUSY_TEAM,
      usage: first ? usageOf(0, {}) : BUSY_USAGE,
      decisions: first ? [] : demoDecisions(m),
    }),
    [m, first],
  );
}
