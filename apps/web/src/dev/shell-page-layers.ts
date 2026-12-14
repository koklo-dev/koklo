import type { Translate } from "@koklo/kit";
import { addCalendarDays, calendarDateIn, zonedInstant } from "@koklo/kit/time";
import type {
  Appearance,
  ShellAccount,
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
function demoNotifications(m: WebMessages, t: Translate, client: boolean): ShellNotification[] {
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
      unread: true,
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

const demoSearch: ShellSearch = async (query) => [
  {
    module: "tickets",
    items: [
      {
        id: "TK-110",
        title: `TK-110 · ${query}`,
        detail: null,
        icon: "confirmation_number",
        app: "tickets",
        path: "/",
      },
    ],
  },
];

/**
 * Search, bell, banner and quick actions of /dev/shell (FinRecherche, FinNotifications, FinToast,
 * FinActionsRapides). `?who=marie` shows the client, `?dnd=1` starts under Do not disturb, `?toast=1` shows a banner.
 */
export function useDemoLayers(m: WebMessages, t: Translate, initialTheme: Appearance) {
  const client = params().get("who") === "marie";
  const [quiet, setQuiet] = useState(params().get("dnd") === "1");
  const [theme, setTheme] = useState<Appearance>(initialTheme);
  const [read, setRead] = useState<ReadonlySet<string>>(new Set());
  const [toast, setToast] = useState(params().get("toast") === "1");
  const items = useMemo(
    () =>
      demoNotifications(m, t, client).map((item) => ({
        ...item,
        unread: item.unread && !read.has(item.id),
      })),
    [m, t, client, read],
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
  const account: ShellAccount = client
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
            detail: m["web.devShell.account.nord"](),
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
  return { notifications, account, search: demoSearch, theme, setTheme };
}
