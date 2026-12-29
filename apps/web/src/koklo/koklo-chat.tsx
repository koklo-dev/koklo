import { KOKLO_SUBJECT_MAX, type KokloContext, type KokloMessage } from "@koklo/contract";
import type { KokloPanelApi } from "@koklo/shell";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { client } from "../lib/api.ts";
import { useMessages } from "../lib/i18n.tsx";
import type { ClientKokloView } from "./client-card.tsx";
import { ConversationList } from "./conversation-list.tsx";
import { Thread } from "./thread.tsx";
import type { ChatMessage } from "./use-koklo-chat.ts";
import "./koklo.css";

/** A stored message as the thread draws it. */
const uiMessageOf = (message: KokloMessage): ChatMessage => ({
  id: message.id,
  role: message.role,
  parts: message.parts as ChatMessage["parts"],
});

/** The names and ids of a page's subject the server takes (`KokloSubject` of the contract): others are left out. */
const SUBJECT_NAME = /^[a-z][A-Za-z0-9]{0,29}$/;
const SUBJECT_ID = /^[^\p{C}<>]{1,80}$/u;

/** What the panel tells the server about where the person is: only what is open, nothing else. */
export function contextOf(
  panel: KokloPanelApi,
  version: string | undefined,
): KokloContext | undefined {
  const { app, page, subject } = panel.context;
  if (!app) return undefined;
  // The page of a list and the words searched are the screen's own: the route alone says where the person is.
  const route = panel.context.route?.split("?")[0];
  const ids = Object.entries(subject ?? {})
    .filter(([name, id]) => SUBJECT_NAME.test(name) && SUBJECT_ID.test(id))
    .slice(0, KOKLO_SUBJECT_MAX);
  return {
    app,
    ...(route && /^\/[A-Za-z0-9/_-]{0,118}$/.test(route) ? { route } : {}),
    ...(page ? { page: page.slice(0, 120) } : {}),
    ...(version ? { version: version.slice(0, 40) } : {}),
    ...(ids.length > 0 ? { subject: Object.fromEntries(ids) } : {}),
  };
}

const conversationsKey = (projectId: string) => ["koklo", "conversations", projectId] as const;

/**
 * Koklo's conversation, in its panel and, enlarged, over the desktop with the person's conversations on the left
 * (KO-206). The panel is aware of the open app and page: that is sent with each message, so "this page" means the page
 * the person is on. Conversations come 20 at a time ("Plus ancien" loads the next batch).
 */
export function KokloChat({
  panel,
  projectId,
  version,
  client: clientView,
  show,
  onChanged,
}: {
  panel: KokloPanelApi;
  projectId: string;
  version: string | undefined;
  /** Set on a client's desktop (KO-308): her Koklo speaks plainly and prepares comments for the team. */
  client?: ClientKokloView | undefined;
  /** A conversation a window asks to show (KO-405), read again each time `times` changes. */
  show?: { readonly id: string; readonly times: number } | undefined;
  /** Koklo changed something the windows show: the host reads it again (`ModuleHost.changed`). */
  onChanged?: (() => void) | undefined;
}) {
  const m = useMessages();
  const queryClient = useQueryClient();
  // `picked` is the conversation the thread was opened on (loaded from the server); `active` also follows a new one.
  const [picked, setPicked] = useState<string | undefined>();
  const [active, setActive] = useState<string | undefined>();
  // A thread is made once per conversation the person picks; the first answer of a new one gives its id without remaking it.
  const [threadKey, setThreadKey] = useState(0);
  const refused = useRef(false);
  // Raised to put the cursor in the input: after a new conversation and when the panel is enlarged or shrunk.
  const [focusRequest, setFocusRequest] = useState(0);
  const wasExpanded = useRef(panel.expanded);
  useEffect(() => {
    if (wasExpanded.current === panel.expanded) return;
    wasExpanded.current = panel.expanded;
    setFocusRequest((n) => n + 1);
  }, [panel.expanded]);
  const list = useInfiniteQuery({
    queryKey: conversationsKey(projectId),
    queryFn: ({ pageParam }) =>
      client.koklo.listConversations({
        projectId,
        ...(pageParam ? { before: pageParam } : {}),
        limit: 20,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    enabled: panel.expanded,
  });
  const opened = useQuery({
    queryKey: ["koklo", "messages", projectId, picked, threadKey],
    queryFn: async () =>
      picked
        ? (await client.koklo.listMessages({ projectId, conversationId: picked })).messages.map(
            uiMessageOf,
          )
        : [],
    // A conversation that was just started has nothing to load: the thread holds it.
    enabled: picked !== undefined,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
  const context = useCallback(() => contextOf(panel, version), [panel, version]);
  const pick = (id: string | undefined) => {
    setPicked(id);
    setActive(id);
    setThreadKey((key) => key + 1);
  };
  // The panel may open for the first time on the conversation asked for, or already hold another one.
  const times = show?.times;
  // biome-ignore lint/correctness/useExhaustiveDependencies: each request, not each render
  useEffect(() => {
    if (!show) return;
    pick(show.id);
    void queryClient.invalidateQueries({ queryKey: conversationsKey(projectId) });
  }, [times]);
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: conversationsKey(projectId) });
  const conversations = list.data?.pages.flatMap((page) => page.conversations) ?? [];
  const waiting = picked !== undefined && opened.data === undefined;
  return (
    <div className="ko-koklo-chat" data-koklo-chat data-expanded={panel.expanded || undefined}>
      {panel.expanded ? (
        <ConversationList
          conversations={conversations}
          current={active}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onOpen={pick}
          onNew={() => {
            pick(undefined);
            setFocusRequest((n) => n + 1);
          }}
          onMore={() => void list.fetchNextPage()}
        />
      ) : null}
      {waiting ? (
        <p className="ko-chat-list__empty" role={opened.isError ? "alert" : "status"}>
          {opened.isError ? m["web.koklo.loadError"]() : m["web.koklo.thinking"]()}
        </p>
      ) : (
        <Thread
          key={threadKey}
          projectId={projectId}
          conversationId={picked}
          initialMessages={opened.data ?? []}
          context={context}
          expanded={panel.expanded}
          hasPage={panel.context.page !== null}
          client={clientView}
          onChanged={onChanged}
          focusRequest={focusRequest}
          onStarted={(id, wasRefused) => {
            setActive(id);
            refused.current = wasRefused;
          }}
          onFinished={() => {
            refresh();
            // A refused message is shown as the server kept it (removed), never as it was typed.
            if (refused.current) {
              refused.current = false;
              setPicked(active);
              setThreadKey((key) => key + 1);
            }
          }}
        />
      )}
    </div>
  );
}
