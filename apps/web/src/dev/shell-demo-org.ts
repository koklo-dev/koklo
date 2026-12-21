import type { MonthlyUsage, TeamSummary } from "@koklo/contract";
import type { ShellProjects } from "@koklo/shell";
import { useMemo, useState } from "react";
import type { WebMessages } from "../lib/i18n.tsx";
import type { OrgData, OrgDecision } from "../os/org/org-data.tsx";
import { projectLine } from "../os/project-stage.ts";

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

/** What `agent.monthlyUsage` returns today: no planned tokens and no leading project until KO-1202. */
const BUSY_USAGE = usageOf(1_200_000, {});

/**
 * The projects as the desktop gets them from `projects.list` (KO-107): a name, a colour, and the version and stage the
 * line under each tile says ("v0.1.0 · construction").
 */
export function demoOrgProjects(m: WebMessages, first: boolean): ShellProjects {
  return {
    items: first
      ? []
      : [
          {
            id: "portail",
            name: m["web.devShell.crumb.project"](),
            color: "#5b3fd9",
            detail: projectLine(m, { version: "0.1.0", stage: "construction" }),
          },
          {
            id: "fidelite",
            name: m["web.devShell.org.project.loyalty"](),
            color: "#0e7490",
            detail: projectLine(m, { version: "0.1.0", stage: "framing" }),
          },
          {
            id: "vitrine",
            name: m["web.devShell.org.project.showcase"](),
            color: "#b45309",
            detail: projectLine(m, { version: "1.2.0", stage: "delivery" }),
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

type Card = "team" | "usage" | "decisions";

/**
 * What the organization's widgets show on the boards: three projects to decide on, or the first day. `failing` names
 * the cards whose data "could not be loaded" (`?fail=team,usage,decisions`), each until its Retry is pressed.
 */
export function useDemoOrgData(
  m: WebMessages,
  first: boolean,
  failing: ReadonlySet<string> = new Set(),
  lea = false,
): OrgData {
  const [retried, setRetried] = useState<ReadonlySet<string>>(new Set());
  return useMemo(() => {
    const failed = (card: Card) => failing.has(card) && !retried.has(card);
    const failure = (card: Card) =>
      failed(card)
        ? { [card]: { retry: () => setRetried((prev) => new Set(prev).add(card)) } }
        : {};
    return {
      organization: { name: "Atelier Lumière", address: "koklo.app/atelier-lumiere" },
      canManage: !lea,
      selfId: lea ? "lea" : "awa",
      ...(lea
        ? {
            welcome: {
              firstName: "Léa",
              role: m["web.role.designer"](),
              project: { name: m["web.devShell.crumb.project"](), open: () => undefined },
            },
          }
        : {}),
      hasAiKey: true,
      projectCount: first ? 0 : 3,
      team: failed("team") ? undefined : first ? FIRST_DAY_TEAM : BUSY_TEAM,
      usage: failed("usage") ? undefined : first ? usageOf(0, {}) : BUSY_USAGE,
      decisions: failed("decisions") ? undefined : first ? [] : demoDecisions(m),
      failures: { ...failure("team"), ...failure("usage"), ...failure("decisions") },
    };
  }, [m, first, failing, retried, lea]);
}
