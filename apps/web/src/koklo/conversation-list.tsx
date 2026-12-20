import type { KokloConversation } from "@koklo/contract";
import { Icon, useFormat } from "@koklo/ui";
import { useMemo } from "react";
import { useMessages } from "../lib/i18n.tsx";
import { groupConversations } from "./groups.ts";

export interface ConversationListProps {
  readonly conversations: readonly KokloConversation[];
  readonly current: string | undefined;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  onOpen(id: string): void;
  onNew(): void;
  onMore(): void;
}

/** Conversations on the left of the enlarged panel (FinKokloPleinEcran): new, grouped by day, "Plus ancien" at the end. */
export function ConversationList(props: ConversationListProps) {
  const m = useMessages();
  const { timeZone } = useFormat();
  const groups = useMemo(
    () => groupConversations(props.conversations, new Date(), timeZone),
    [props.conversations, timeZone],
  );
  const heading = {
    today: m["web.koklo.today"](),
    yesterday: m["web.koklo.yesterday"](),
    week: m["web.koklo.week"](),
    earlier: m["web.koklo.earlier"](),
  } as const;
  return (
    <nav className="ko-chat-list" aria-label={m["web.koklo.conversations"]()}>
      <button type="button" className="ko-chat-new" onClick={props.onNew}>
        <Icon name="edit_square" size={18} />
        {m["web.koklo.newConversation"]()}
      </button>
      {groups.length === 0 ? (
        <p className="ko-chat-list__empty">{m["web.koklo.noConversations"]()}</p>
      ) : null}
      {groups.map((group) => (
        <section key={group.key} aria-label={heading[group.key]}>
          <h3 className="ko-chat-list__group">{heading[group.key]}</h3>
          {group.conversations.map((conversation) => (
            <button
              key={conversation.id}
              type="button"
              className="ko-chat-item"
              aria-current={conversation.id === props.current ? "true" : undefined}
              onClick={() => props.onOpen(conversation.id)}
            >
              <span className="ko-chat-item__title">
                {conversation.title || m["web.koklo.newConversation"]()}
              </span>
              <span className="ko-chat-item__sub">
                {conversation.context?.page ?? m["web.koklo.projectDesktop"]()}
              </span>
            </button>
          ))}
        </section>
      ))}
      {props.hasMore ? (
        <button
          type="button"
          className="ko-chat-more"
          disabled={props.loadingMore}
          onClick={props.onMore}
        >
          {props.loadingMore ? m["web.koklo.loadingOlder"]() : m["web.koklo.older"]()}
        </button>
      ) : null}
    </nav>
  );
}
