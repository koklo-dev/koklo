import type { Translate } from "@koklo/kit";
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

/** The bell of FinNotifications, from the same message keys as the demo data of `pnpm seed`. */
function demoNotifications(t: Translate, client: boolean): ShellNotification[] {
  const note = (
    id: string,
    app: string,
    minutes: number,
    unread: boolean,
    message: { key: string; params?: Record<string, string> },
    detail?: string,
  ): ShellNotification => ({
    id,
    app,
    title: t(message),
    detail: detail ? t(detail) : null,
    createdAt: minutesAgo(minutes),
    unread,
  });
  const organization = "Atelier Lumière";
  if (client) {
    return [
      note(
        "m1",
        "idea",
        32,
        true,
        {
          key: "kit.notification.projectShared",
          params: { person: "Awa Diallo", project: "Portail de réservation" },
        },
        "kit.notification.detail.project",
      ),
      note("m2", "settings", 60 * 50, false, {
        key: "kit.notification.welcome",
        params: { organization },
      }),
    ];
  }
  return [
    note(
      "a1",
      "team",
      18,
      true,
      {
        key: "kit.notification.memberJoined",
        params: { person: "Léa Martin", organization },
      },
      "kit.notification.detail.team",
    ),
    note(
      "a2",
      "delivery",
      55,
      true,
      {
        key: "kit.notification.syncConflict",
        params: { item: "F-003" },
      },
      "kit.notification.detail.sync",
    ),
    note(
      "a3",
      "settings",
      140,
      true,
      { key: "kit.notification.githubExpired" },
      "kit.notification.detail.githubExpired",
    ),
    note(
      "a4",
      "team",
      60 * 26,
      false,
      {
        key: "kit.notification.memberJoined",
        params: { person: "Moussa Keita", organization },
      },
      "kit.notification.detail.team",
    ),
  ];
}

const demoSearch: ShellSearch = async (query) => [
  {
    module: "tickets",
    items: [{ id: "TK-110", title: `TK-110 · ${query}`, detail: null, app: "tickets", path: "/" }],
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
      demoNotifications(t, client).map((item) => ({
        ...item,
        unread: item.unread && !read.has(item.id),
      })),
    [t, client, read],
  );
  const notifications: ShellNotifications = {
    items,
    unread: items.filter((item) => item.unread).length,
    arrived: toast ? (items[0] ?? null) : null,
    onRead: (item) => setRead((all) => new Set([...all, item.id])),
    onMarkAllRead: () => setRead(new Set(items.map((item) => item.id))),
    onArrivedDone: () => setToast(false),
  };
  const account: ShellAccount = client
    ? {
        name: "Marie Lefèvre",
        detail: m["web.account.detail"]({
          role: m["web.role.client"](),
          organization: "Salon Lumière",
        }),
        kind: "client",
        doNotDisturb: quiet,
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
        organizations: [
          { id: "atelier", name: "Atelier Lumière", detail: m["web.role.owner"](), current: true },
          { id: "nord", name: "Studio Nord", detail: m["web.role.dev"](), current: false },
        ],
        onOrganization: () => undefined,
        doNotDisturb: quiet,
        onDoNotDisturbChange: setQuiet,
        agents: { app: "agents" },
        onSignOut: () => undefined,
      };
  return { notifications, account, search: demoSearch, theme, setTheme };
}
