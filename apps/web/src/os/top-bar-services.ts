import type { Me, Notification, Role } from "@koklo/contract";
import type { MessageCatalog } from "@koklo/kit";
import type {
  Appearance,
  ShellAccount,
  ShellNotification,
  ShellNotifications,
  ShellSearch,
} from "@koklo/shell";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import { LEGAL_ROUTES, legalHref } from "../legal/routes.ts";
import { client, orpc } from "../lib/api.ts";
import { authClient } from "../lib/auth.ts";
import { useLocale, useMessages, useTranslate, type WebMessageKey } from "../lib/i18n.tsx";

/** Notifications loaded at a time; "Plus ancien" loads the next batch (ux-rules.md: batches of 20). */
export const NOTIFICATIONS_BATCH = 20;

export const ROLE_LABELS: Readonly<Record<Role, WebMessageKey>> = {
  owner: "web.role.owner",
  admin: "web.role.admin",
  dev: "web.role.dev",
  designer: "web.role.designer",
  client: "web.role.client",
  business: "web.role.business",
};

/** Makes another organization the active one, then reads everything again from there. */
export function useSwitchOrganization() {
  const navigate = useNavigate({ from: "/" });
  const queryClient = useQueryClient();
  return async (organizationId: string) => {
    await client.team.setActiveOrganization({ organizationId });
    await navigate({ search: {} });
    await queryClient.invalidateQueries();
  };
}

function browserStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * A setting of the person kept in this browser (Do not disturb, light or dark) until the API stores desktop
 * preferences.
 */
export function usePersonSetting<T extends string>(
  key: string,
  parse: (raw: string | null) => T,
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => parse(browserStorage()?.getItem(key) ?? null));
  const update = useCallback(
    (next: T) => {
      setValue(next);
      browserStorage()?.setItem(key, next);
    },
    [key],
  );
  return [value, update];
}

export const doNotDisturbKey = (userId: string) => `koklo.web.doNotDisturb.${userId}`;
export const appearanceKey = (userId: string) => `koklo.web.appearance.${userId}`;
export const parseAppearance = (raw: string | null): Appearance =>
  raw === "dark" ? "dark" : "light";
const parseFlag = (raw: string | null): "on" | "off" => (raw === "on" ? "on" : "off");

/** How some notifications look: what happened as an icon, and the banner's own button. */
const NOTIFICATION_LOOKS: Readonly<
  Record<string, { readonly icon: string; readonly action?: WebMessageKey }>
> = {
  "kit.notification.githubExpired": {
    icon: "key_off",
    action: "web.notification.githubExpired.action",
  },
};

/** The bell's notifications, rendered when read in the reader's language (KO-024), and the banner of a new one. */
export function useNotifications(
  catalogs?: readonly MessageCatalog[],
): ShellNotifications & { arrive(id: string): void } {
  const t = useTranslate(catalogs);
  const queryClient = useQueryClient();
  const [arrivedId, setArrivedId] = useState<string | null>(null);
  const list = useInfiniteQuery(
    orpc.notifications.list.infiniteOptions({
      input: (before: string | undefined) => ({
        limit: NOTIFICATIONS_BATCH,
        ...(before ? { before } : {}),
      }),
      initialPageParam: undefined,
      getNextPageParam: (page) => (page.hasMore ? page.items.at(-1)?.createdAt : undefined),
    }),
  );
  const refresh = () => queryClient.invalidateQueries({ queryKey: orpc.notifications.key() });
  const markRead = useMutation(orpc.notifications.markRead.mutationOptions({ onSuccess: refresh }));
  const markAllRead = useMutation(
    orpc.notifications.markAllRead.mutationOptions({ onSuccess: refresh }),
  );
  const lookOf = useCallback(
    (message: string) => {
      const look = NOTIFICATION_LOOKS[message];
      return look
        ? { icon: look.icon, action: look.action ? t({ key: look.action, params: {} }) : null }
        : {};
    },
    [t],
  );
  const view = useCallback(
    (item: Notification): ShellNotification => ({
      id: item.id,
      app: item.app,
      path: item.path,
      title: t(item.message),
      detail: item.detail ? t(item.detail) : null,
      ...lookOf(item.message.key),
      createdAt: item.createdAt,
      unread: !item.read,
    }),
    [t, lookOf],
  );
  const items = useMemo(
    () => (list.data?.pages ?? []).flatMap((page) => page.items).map(view),
    [list.data, view],
  );
  const arrived = arrivedId ? (items.find((item) => item.id === arrivedId) ?? null) : null;
  return {
    items,
    unread: list.data?.pages[0]?.unread ?? 0,
    hasMore: list.hasNextPage,
    arrived,
    onRead: (item) => {
      if (item.unread) markRead.mutate({ ids: [item.id] });
    },
    onMarkAllRead: () => markAllRead.mutate({}),
    onLoadOlder: () => void list.fetchNextPage(),
    onArrivedDone: () => setArrivedId(null),
    arrive: setArrivedId,
  };
}

/** The avatar's quick actions: who, Do not disturb, the organizations (team only), sign out. */
export function useAccount(
  me: Me,
  options: {
    switchOrganization(id: string): void;
    /** The app My agents opens until the agents app arrives. */
    agentsApp: string;
    /** Which desktop the account is on: the server's call (`desktop.get`), not the organization's role. */
    kind: "team" | "client";
    /** The people of the agency, once known: the current organization then says "4 personnes · 3 projets". */
    people?: number | undefined;
  },
): ShellAccount & { setDoNotDisturb(on: boolean): void } {
  const m = useMessages();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [quiet, setQuiet] = usePersonSetting(doNotDisturbKey(me.user.id), parseFlag);
  const active = me.organizations.find((org) => org.id === me.activeOrganizationId);
  const role = active ? m[ROLE_LABELS[active.role]]() : "";
  const setDoNotDisturb = (on: boolean) => setQuiet(on ? "on" : "off");
  return {
    name: me.user.name,
    image: me.user.image,
    detail: active ? m["web.account.detail"]({ role, organization: active.name }) : me.user.email,
    kind: options.kind,
    organizations: me.organizations.map((org) => ({
      id: org.id,
      name: org.name,
      detail:
        org.id === me.activeOrganizationId && options.people !== undefined
          ? m["web.account.orgCounts"]({ people: options.people, projects: org.projectCount })
          : m[ROLE_LABELS[org.role]](),
      current: org.id === me.activeOrganizationId,
    })),
    onOrganization: options.switchOrganization,
    doNotDisturb: quiet === "on",
    onDoNotDisturbChange: setDoNotDisturb,
    setDoNotDisturb,
    agents: { app: options.agentsApp, path: "/agents" },
    links: [
      {
        label: m["web.legal.link.privacy"](),
        href: legalHref(LEGAL_ROUTES.privacy, locale),
        icon: "policy",
      },
      {
        label: m["web.legal.link.legal"](),
        href: legalHref(LEGAL_ROUTES.legal, locale),
        icon: "gavel",
      },
    ],
    onSignOut: () => {
      void authClient.signOut().then(() => {
        queryClient.clear();
        window.location.assign("/");
      });
    },
  };
}

/** Search ⌘K: the modules' results for the open project, their lines rendered in the reader's language. */
export function useModuleSearch(
  projectId: string | undefined,
  catalogs?: readonly MessageCatalog[],
): ShellSearch {
  const t = useTranslate(catalogs);
  return useCallback<ShellSearch>(
    async (query, signal) => {
      const { groups } = await client.search.query(
        { query, projectId: projectId ?? null },
        { signal },
      );
      return groups.map((group) => ({
        module: group.module,
        items: group.items.map((item) => ({
          id: item.id,
          title: item.title,
          detail: item.detail ? t(item.detail) : null,
          app: item.app,
          path: item.path,
        })),
      }));
    },
    [projectId, t],
  );
}
