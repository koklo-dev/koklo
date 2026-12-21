import type { Me } from "@koklo/contract";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "../src/lib/i18n.tsx";
import {
  appearanceKey,
  doNotDisturbKey,
  parseAppearance,
  useAccount,
  useModuleSearch,
  useNotifications,
  usePersonSetting,
} from "../src/os/top-bar-services.ts";

function wrapper(locale: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <LocaleProvider locale={locale}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </LocaleProvider>
  );
}

/**
 * Answers the oRPC calls of the screen: `/rpc/<path>` → the JSON the handler would send. Installed before the
 * modules load: the oRPC link keeps the `fetch` it finds then.
 */
const rpc = vi.hoisted(() => {
  const state = {
    answers: {} as Record<string, (input: unknown) => unknown>,
    calls: [] as { path: string; input: unknown }[],
  };
  globalThis.fetch = async (request: RequestInfo | URL) => {
    const req = request as Request;
    const path = new URL(req.url).pathname.replace(/^\/rpc\//, "");
    const body = (await req.json().catch(() => ({}))) as { json?: unknown };
    state.calls.push({ path, input: body.json });
    const answer = state.answers[path];
    if (!answer) return new Response("{}", { status: 404 });
    return Response.json({ json: answer(body.json) });
  };
  return state;
});

function serve(answers: Record<string, (input: unknown) => unknown>) {
  rpc.answers = answers;
  rpc.calls = [];
  return rpc.calls;
}

const me = (role: Me["organizations"][number]["role"]): Me => ({
  user: { id: "demo-awa", name: "Awa Diallo", email: "awa@example.com", image: null },
  organizations: [
    { id: "atelier", name: "Atelier Lumière", slug: "atelier", role },
    { id: "nord", name: "Studio Nord", slug: "nord", role: "dev" },
  ],
  activeOrganizationId: "atelier",
});

beforeEach(() => window.localStorage.clear());

describe("settings kept in the browser (KO-011)", () => {
  it("reads and writes a person's setting", () => {
    window.localStorage.setItem(appearanceKey("awa"), "dark");
    const { result } = renderHook(() => usePersonSetting(appearanceKey("awa"), parseAppearance));
    expect(result.current[0]).toBe("dark");
    act(() => result.current[1]("light"));
    expect(result.current[0]).toBe("light");
    expect(window.localStorage.getItem(appearanceKey("awa"))).toBe("light");
    expect(parseAppearance(null)).toBe("light");
  });
});

describe("quick actions of the web app (KO-011)", () => {
  it("describes a team member, with her organizations, and keeps Do not disturb", () => {
    const { result } = renderHook(
      () =>
        useAccount(me("owner"), {
          switchOrganization: vi.fn(),
          agentsApp: "settings",
          kind: "team",
        }),
      { wrapper: wrapper("fr-FR") },
    );
    expect(result.current.kind).toBe("team");
    expect(result.current.detail).toBe("Propriétaire · Atelier Lumière");
    expect(result.current.organizations?.map((org) => [org.name, org.detail, org.current])).toEqual(
      [
        ["Atelier Lumière", "Propriétaire", true],
        ["Studio Nord", "Développeur·euse", false],
      ],
    );
    expect(result.current.agents).toEqual({ app: "settings", path: "/agents" });
    expect(result.current.doNotDisturb).toBe(false);
    act(() => result.current.onDoNotDisturbChange(true));
    expect(result.current.doNotDisturb).toBe(true);
    expect(window.localStorage.getItem(doNotDisturbKey("demo-awa"))).toBe("on");
  });

  it("makes a client's quick actions a client's", () => {
    const { result } = renderHook(
      () =>
        useAccount(me("client"), {
          switchOrganization: vi.fn(),
          agentsApp: "settings",
          kind: "client",
        }),
      { wrapper: wrapper("en-US") },
    );
    expect(result.current.kind).toBe("client");
    expect(result.current.detail).toBe("Client · Atelier Lumière");
  });
});

/** A module's catalog as the desktop finds it: message functions by key (here the idea's two notification texts). */
const ideaCatalog = {
  "idea.notification.commented": (p: { person: string }) =>
    `${p.person} commented on Who it is for`,
  "idea.notification.commentedDetail": () => "Idea › Who it is for · to handle",
};
const stored = (id: string, read: boolean) => ({
  id,
  app: "sync",
  path: null,
  projectId: null,
  message: { key: "kit.notification.syncConflict", params: { item: "F-003" } },
  detail: { key: "kit.notification.detail.sync", params: {} },
  createdAt: "2026-02-12T10:42:00.000Z",
  read,
});

describe("notifications of the web app (KO-011)", () => {
  it("renders stored keys in the reader's language, and marks them read", async () => {
    const calls = serve({
      "notifications/list": () => ({
        items: [stored("0d1e0000-0000-4000-8000-000000000101", false)],
        unread: 1,
        hasMore: false,
      }),
      "notifications/markRead": () => ({ unread: 0 }),
      "notifications/markAllRead": () => ({ unread: 0 }),
    });
    const { result } = renderHook(() => useNotifications(), { wrapper: wrapper("en-US") });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.items[0]).toMatchObject({
      title: "Conflict to resolve on F-003",
      detail: "Sync · changed in Koklo and on GitHub",
      unread: true,
    });
    expect(result.current.unread).toBe(1);

    act(() => result.current.arrive("0d1e0000-0000-4000-8000-000000000101"));
    expect(result.current.arrived?.title).toBe("Conflict to resolve on F-003");
    act(() => result.current.onArrivedDone?.());
    expect(result.current.arrived).toBeNull();

    act(() => result.current.onRead(result.current.items[0] as never));
    act(() => result.current.onMarkAllRead());
    await waitFor(() =>
      expect(calls.filter((call) => call.path === "notifications/markRead")).toHaveLength(1),
    );
    await waitFor(() =>
      expect(calls.filter((call) => call.path === "notifications/markAllRead")).toHaveLength(1),
    );
  });

  it("renders a module's own notification with the module's catalog, not as 'Action in idea' (found by the journey, KO-309)", async () => {
    const item = {
      ...stored("0d1e0000-0000-4000-8000-000000000104", false),
      app: "idea",
      message: {
        key: "idea.notification.commented",
        params: { named: "yes", person: "Marie", page: "pourQui" },
      },
      detail: { key: "idea.notification.commentedDetail", params: { page: "pourQui" } },
    };
    serve({ "notifications/list": () => ({ items: [item], unread: 1, hasMore: false }) });
    const { result: bare } = renderHook(() => useNotifications(), { wrapper: wrapper("en-US") });
    await waitFor(() => expect(bare.current.items).toHaveLength(1));
    expect(bare.current.items[0]?.title).toBe("Action in idea");
    const { result } = renderHook(() => useNotifications([ideaCatalog]), {
      wrapper: wrapper("en-US"),
    });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.items[0]).toMatchObject({
      title: "Marie commented on Who it is for",
      detail: "Idea › Who it is for · to handle",
    });
  });

  it("gives the expired GitHub token its icon and its button to renew (KO-105)", async () => {
    serve({
      "notifications/list": () => ({
        items: [
          {
            ...stored("0d1e0000-0000-4000-8000-000000000103", false),
            app: "settings",
            path: "/github",
            message: { key: "kit.notification.githubExpired", params: {} },
            detail: { key: "kit.notification.detail.githubExpired", params: {} },
          },
        ],
        unread: 1,
        hasMore: false,
      }),
    });
    const { result } = renderHook(() => useNotifications(), { wrapper: wrapper("en-US") });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.items[0]).toMatchObject({
      app: "settings",
      path: "/github",
      title: "The GitHub token has expired",
      icon: "key_off",
      action: "Reconnect",
    });
  });

  it("asks the modules for search results and renders their lines", async () => {
    const calls = serve({
      "search/query": () => ({
        groups: [
          {
            module: "sync",
            items: [
              {
                id: "F-003",
                title: "Annuler un rendez-vous",
                detail: { key: "kit.notification.detail.project", params: {} },
                app: "sync",
                path: "/",
              },
            ],
          },
        ],
      }),
    });
    const { result } = renderHook(() => useModuleSearch("0d1e0000-0000-4000-8000-000000000010"), {
      wrapper: wrapper("fr-FR"),
    });
    const groups = await result.current("annul", new AbortController().signal);
    expect(groups).toEqual([
      {
        module: "sync",
        items: [
          {
            id: "F-003",
            title: "Annuler un rendez-vous",
            detail: "Votre projet",
            app: "sync",
            path: "/",
          },
        ],
      },
    ]);
    expect(calls[0]).toEqual({
      path: "search/query",
      input: { query: "annul", projectId: "0d1e0000-0000-4000-8000-000000000010" },
    });
  });
});
