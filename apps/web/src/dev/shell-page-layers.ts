import type { Translate } from "@koklo/kit";
import { addCalendarDays, calendarDateIn, zonedInstant } from "@koklo/kit/time";
import type {
  Appearance,
  ShellAccount,
  ShellAppStatus,
  ShellNotification,
  ShellNotifications,
  ShellSearch,
} from "@koklo/shell";
import { useMemo, useState } from "react";
import type { WebMessages } from "../lib/i18n.tsx";

const params = () => new URLSearchParams(window.location.search);
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

/** The browser's time zone: the demo has no person with a time zone of their own. */
const demoTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** A demo time: that many days ago, at that local hour (the boards' clock times, "10:42", "hier", "9 févr."). */
function at(daysAgo: number, hour: number, minute: number): string {
  const zone = demoTimeZone();
  const day = addCalendarDays(calendarDateIn(Date.now(), zone), -daysAgo);
  return zonedInstant(day, { hour, minute }, zone).toISOString();
}

/**
 * The bell of FinNotifications and the banner of FinToast, with the boards' notifications. The client's are the demo
 * data of `pnpm seed`.
 */
function demoNotifications(
  m: WebMessages,
  t: Translate,
  client: boolean,
  org: boolean,
): ShellNotification[] {
  if (client) {
    return [
      {
        id: "m1",
        app: "idea",
        title: t({
          key: "kit.notification.projectShared",
          params: { person: "Awa Diallo", project: "Portail de réservation" },
        }),
        detail: t("kit.notification.detail.project"),
        createdAt: minutesAgo(32),
        unread: true,
      },
      {
        id: "m2",
        app: "settings",
        title: t({ key: "kit.notification.welcome", params: { organization: "Atelier Lumière" } }),
        createdAt: minutesAgo(60 * 50),
        unread: false,
      },
    ];
  }
  return [
    ...(org
      ? [
          {
            // The worker saw GitHub refuse the token (FinOrgNotifications).
            id: "g1",
            app: "settings",
            path: "/github",
            icon: "key_off",
            title: t("kit.notification.githubExpired"),
            detail: t("kit.notification.detail.githubExpired"),
            createdAt: at(0, 9, 2),
            unread: true,
          },
        ]
      : []),
    {
      id: "a1",
      app: "tickets",
      path: "/",
      icon: "confirmation_number",
      title: m["web.devShell.note.pullRequest"](),
      detail: m["web.devShell.note.pullRequestDetail"](),
      createdAt: at(0, 10, 42),
      unread: true,
    },
    {
      id: "a2",
      app: "tickets",
      icon: "warning",
      title: m["web.devShell.note.gap"](),
      detail: m["web.devShell.note.gapDetail"](),
      createdAt: at(0, 10, 5),
      unread: true,
    },
    {
      // From Koklo itself: no app of the desktop sent it.
      id: "a3",
      app: "koklo",
      icon: "auto_awesome",
      title: m["web.devShell.note.tests"](),
      detail: m["web.devShell.note.testsDetail"](),
      createdAt: at(0, 9, 15),
      unread: !org,
    },
    {
      id: "a4",
      app: "review",
      icon: "chat_bubble",
      title: m["web.devShell.note.comment"](),
      detail: m["web.devShell.note.commentDetail"](),
      createdAt: at(1, 16, 20),
      unread: false,
    },
    {
      id: "a5",
      app: "versions",
      icon: "sell",
      title: m["web.devShell.note.signed"](),
      detail: m["web.devShell.note.signedDetail"](),
      createdAt: at(3, 11, 0),
      unread: false,
    },
  ];
}

/** The notification that arrives with `?toast=1` (FinToast). */
const demoArrival = (m: WebMessages): ShellNotification => ({
  id: "a0",
  app: "tickets",
  path: "/",
  icon: "confirmation_number",
  title: m["web.devShell.note.ready"](),
  detail: m["web.devShell.note.readyDetail"](),
  action: m["web.devShell.note.readyAction"](),
  createdAt: at(0, 10, 44),
  unread: true,
});

/** The demo project's results, whatever the words (FinRecherche shows "annul"): a ticket, a feature and a scenario. */
const demoSearch =
  (m: WebMessages): ShellSearch =>
  async () => [
    {
      module: "tickets",
      items: [
        {
          id: "TK-110",
          title: m["web.devShell.search.ticket"](),
          detail: m["web.devShell.search.ticketWhere"](),
          icon: "confirmation_number",
          app: "tickets",
        },
      ],
    },
    {
      module: "framing",
      items: [
        {
          id: "F-003",
          title: m["web.devShell.search.feature"](),
          detail: m["web.devShell.search.featureWhere"](),
          icon: "description",
          color: "#2563eb",
          app: "framing",
        },
        {
          id: "TS-011",
          title: m["web.devShell.search.scenario"](),
          detail: m["web.devShell.search.scenarioWhere"](),
          icon: "science",
          color: "#16a34a",
          app: "framing",
        },
      ],
    },
  ];

/**
 * Where the demo project's apps stand. The desktop board shows it in framing (FinBureauCadrage); the search board
 * (`?status=build`) shows it being built, so Tickets and Versions are its current apps. The apps that still wait for
 * their stage say it themselves.
 */
const demoAppStatus = (m: WebMessages, building: boolean): Record<string, ShellAppStatus> =>
  building
    ? {
        tickets: { line: m["web.devShell.status.tickets"](), current: true },
        versions: { line: m["web.devShell.status.versions"](), current: true },
      }
    : {
        idea: { line: m["web.devShell.status.idea"]() },
        framing: { line: m["web.devShell.status.framing"](), current: true },
        review: { line: m["web.devShell.status.review"](), current: true },
        versions: { line: m["web.devShell.status.versionsFraming"](), current: true },
        team: { line: m["web.devShell.status.team"]() },
      };

/**
 * Search, bell, banner and quick actions of /dev/shell (FinRecherche, FinNotifications, FinToast,
 * FinActionsRapides). `?who=marie` shows the client, `?who=lea&view=org` the new Designer's desktop (FinArriveeLea), `?dnd=1` starts under Do not disturb, `?toast=1` shows a banner.
 */
export function useDemoLayers(m: WebMessages, t: Translate, initialTheme: Appearance, org = false) {
  const client = params().get("who") === "marie";
  const lea = params().get("who") === "lea";
  const [quiet, setQuiet] = useState(params().get("dnd") === "1");
  const [theme, setTheme] = useState<Appearance>(initialTheme);
  const [read, setRead] = useState<ReadonlySet<string>>(new Set());
  const [toast, setToast] = useState(params().get("toast") === "1");
  const items = useMemo(
    () =>
      demoNotifications(m, t, client, org).map((item) => ({
        ...item,
        unread: item.unread && !read.has(item.id),
      })),
    [m, t, client, org, read],
  );
  const notifications: ShellNotifications = {
    items,
    unread: items.filter((item) => item.unread).length,
    hasMore: !client,
    onLoadOlder: () => undefined,
    arrived: toast ? (client ? (items[0] ?? null) : demoArrival(m)) : null,
    onRead: (item) => setRead((all) => new Set([...all, item.id])),
    onMarkAllRead: () => setRead(new Set(items.map((item) => item.id))),
    onArrivedDone: () => setToast(false),
  };
  const account: ShellAccount = lea
    ? {
        name: "Léa Martin",
        detail: m["web.account.detail"]({
          role: m["web.role.designer"](),
          organization: "Atelier Lumière",
        }),
        kind: "team",
        tone: "pink",
        doNotDisturb: quiet,
        doNotDisturbUntil: at(0, 18, 0),
        onDoNotDisturbChange: setQuiet,
        agents: { app: "agents" },
        onSignOut: () => undefined,
      }
    : client
      ? {
          name: "Marie Lefèvre",
          detail: m["web.devShell.account.marie"](),
          kind: "client",
          tone: "teal",
          doNotDisturb: quiet,
          doNotDisturbUntil: at(0, 18, 0),
          onDoNotDisturbChange: setQuiet,
          onSignOut: () => undefined,
        }
      : {
          name: "Awa Diallo",
          detail: m["web.account.detail"]({
            role: m["web.role.owner"](),
            organization: "Atelier Lumière",
          }),
          kind: "team",
          tone: "amber",
          organizations: [
            {
              id: "atelier",
              name: "Atelier Lumière",
              detail: m["web.devShell.account.atelier"](),
              current: true,
            },
            {
              id: "nord",
              name: "Studio Nord",
              detail: m["web.role.dev"](),
              color: "#0e7490",
              current: false,
            },
          ],
          onOrganization: () => undefined,
          doNotDisturb: quiet,
          doNotDisturbUntil: at(0, 18, 0),
          onDoNotDisturbChange: setQuiet,
          agents: { app: "agents" },
          onSignOut: () => undefined,
        };
  const search = useMemo(() => demoSearch(m), [m]);
  const appStatus = useMemo(() => demoAppStatus(m, params().get("status") === "build"), [m]);
  return { notifications, account, search, appStatus, theme, setTheme };
}
