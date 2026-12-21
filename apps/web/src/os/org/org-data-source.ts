import type { Me } from "@koklo/contract";
import { createFormatter } from "@koklo/kit";
import { daysBetween } from "@koklo/kit/format";
import { useQuery } from "@tanstack/react-query";
import { roleLabel } from "../../account/invitation-screen.tsx";
import { orpc } from "../../lib/api.ts";
import { useLocale, useMessages, type WebMessages } from "../../lib/i18n.tsx";
import type { OrgData, OrgDecision } from "./org-data.tsx";

type Part = "morning" | "afternoon" | "evening" | "yesterday" | "other";

/**
 * When the token expired, as the line under "Reconnecter GitHub" says it: "ce matin", "cet après-midi", "ce soir"
 * on the same day, "hier", else the date; the day and the hour are the reader's.
 */
export function expiredWhen(
  iso: string,
  locale: string,
  timeZone: string,
  now: Date = new Date(),
): { part: Part; date: string } {
  const format = createFormatter(locale, timeZone);
  const days = daysBetween(format.calendarDateOf(iso), format.calendarDateOf(now));
  const date = format.date(iso, { day: "numeric", month: "short" });
  if (days === 1) return { part: "yesterday", date };
  if (days !== 0) return { part: "other", date };
  const hour = Number(format.time(iso, { hour: "numeric", hourCycle: "h23" }).replace(/\D/g, ""));
  return { part: hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening", date };
}

/** The line the desktop adds when GitHub refused an installation: where to renew it, and since when. */
export function githubDecision(
  expiredAt: string,
  m: WebMessages,
  locale: string,
  timeZone: string,
  now?: Date,
): OrgDecision {
  const { part, date } = expiredWhen(expiredAt, locale, timeZone, now);
  return {
    id: "github-token",
    icon: "key_off",
    title: m["web.org.decide.githubTitle"](),
    detail: m["web.org.decide.githubDetail"]({ when: part, date }),
    app: "settings",
    path: "/github",
  };
}

/** How long the welcome card stays: the first week of a member who does not manage the organization (KO-303). */
export const WELCOME_DAYS = 7;

/** Someone in the agency, not managing it, who joined less than a week ago. */
export function isNew(
  organization: Me["organizations"][number] | undefined,
  canManage: boolean,
  isClient: boolean,
  now: Date = new Date(),
): boolean {
  if (!organization || canManage || isClient) return false;
  return now.getTime() - new Date(organization.joinedAt).getTime() < WELCOME_DAYS * 86_400_000;
}

/**
 * What the organization's widgets read (KO-105): the projects, the team and the month's usage come from the
 * operations `projects.list`, `team.summary` and `agent.monthlyUsage`; what waits for a decision is, for now, the
 * GitHub token an Owner or an Admin has to renew (the apps of the projects add theirs as they arrive).
 */
export function useOrganizationData(
  me: Me,
  options: {
    projectCount: number | undefined;
    canManage: boolean;
    /** A project is open: the organization's desktop is not on screen, so its figures are not asked for. */
    inProject?: boolean;
    /** The first project, which the welcome card of a new member offers to open. */
    firstProject?: { name: string; open(): void };
  },
): OrgData {
  const m = useMessages();
  const locale = useLocale();
  const organization = me.organizations.find((org) => org.id === me.activeOrganizationId);
  const isClient = organization?.role === "client" || organization?.role === "business";
  const manages = options.canManage && !options.inProject;
  const team = useQuery({ ...orpc.team.summary.queryOptions(), enabled: !isClient });
  const usage = useQuery({ ...orpc.agent.monthlyUsage.queryOptions(), enabled: manages });
  const github = useQuery({ ...orpc.settings.getGithub.queryOptions(), enabled: manages });
  const timeZone = me.preferences.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  // Without the GitHub app (`GIT_MODE=local`) there is nothing to renew: Settings says so, and so does the desktop.
  const expired = (github.data?.mode === "github" ? github.data.installations : []).flatMap(
    (item) => (item.tokenExpiredAt ? [item.tokenExpiredAt] : []),
  );
  const oldest = expired.sort()[0];
  const decisions: OrgDecision[] | undefined =
    manages && github.isPending
      ? undefined
      : oldest
        ? [githubDecision(oldest, m, locale, timeZone)]
        : [];
  return {
    organization: {
      name: organization?.name ?? "",
      address: `${window.location.host}/${organization?.slug ?? ""}`,
    },
    canManage: options.canManage,
    selfId: me.user.id,
    ...(isNew(organization, options.canManage, isClient)
      ? {
          welcome: {
            firstName: me.user.name.trim().split(/\s+/)[0] ?? me.user.name,
            role: roleLabel(m, organization?.role ?? null),
            ...(options.firstProject ? { project: options.firstProject } : {}),
          },
        }
      : {}),
    hasAiKey: organization?.hasAiKey ?? false,
    projectCount: options.projectCount,
    team: team.data,
    usage: usage.data,
    decisions,
    failures: {
      ...(team.isError ? { team: { retry: () => void team.refetch() } } : {}),
      ...(usage.isError ? { usage: { retry: () => void usage.refetch() } } : {}),
      ...(github.isError ? { decisions: { retry: () => void github.refetch() } } : {}),
    },
  };
}
