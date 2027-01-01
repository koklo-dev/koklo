import type { Formatter } from "@koklo/kit";
import { avatarToneOf, initialsOf, useModuleHost } from "@koklo/shell";
import { useFormat } from "@koklo/ui";
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { SupportId } from "../../domain/screens.ts";
import type { CommentsRead } from "../../operations/comments.ts";
import type { MockupRead } from "../../operations/mockup.ts";
import { firstName, useNow } from "./agent-tab.tsx";
import { ChangeRequests } from "./review-tab.tsx";
import type { Messages } from "./words.ts";

export type CommentThread = CommentsRead["threads"][number];

/** The client's pinned words on a screen (`mockups.comments`), read again when something changed here or elsewhere. */
export type CommentsState =
  | { readonly kind: "none" }
  | { readonly kind: "loading" }
  | { readonly kind: "failed"; retry(): void }
  | { readonly kind: "read"; readonly data: CommentsRead; reload(): void };

/** The threads of a drawn screen (KO-809); `none` for a screen not drawn (nobody pins a word on nothing). */
export function useComments(screenId: string | undefined, revision: number | undefined) {
  const { projectId, call, onChanged } = useModuleHost();
  const [state, setState] = useState<{ key: string; read: CommentsState }>();
  const key = `${screenId}@${revision}`;
  const latest = useRef(0);
  const reload = useCallback(() => {
    const read = () => {
      if (!screenId) return;
      latest.current += 1;
      const mine = latest.current;
      call<CommentsRead>("mockups.comments", { projectId, screenId }).then(
        (data) =>
          mine === latest.current && setState({ key, read: { kind: "read", data, reload: read } }),
        () => {
          if (mine !== latest.current) return;
          // What was read stays when a later read fails.
          setState((before) =>
            before?.key === key && before.read.kind === "read"
              ? before
              : { key, read: { kind: "failed", retry: read } },
          );
        },
      );
    };
    read();
  }, [call, projectId, screenId, key]);
  useEffect(() => reload(), [reload]);
  useEffect(() => (screenId ? onChanged?.(reload) : undefined), [onChanged, reload, screenId]);
  if (!screenId) return { kind: "none" } as CommentsState;
  return state?.key === key ? state.read : ({ kind: "loading" } as CommentsState);
}

const dayOf = (date: string) =>
  Date.UTC(...(date.split("-").map(Number) as [number, number, number]));

/**
 * When a word was written, as the thread says it (board FinMaquettesAvis): "ce matin", "cet après-midi", "ce soir" the
 * same day, "hier", else the date; the day and the hour are the reader's.
 */
export function whenWords(m: Messages, iso: string, format: Formatter, now: number): string {
  const days = Math.round(
    (dayOf(format.calendarDateOf(new Date(now))) - dayOf(format.calendarDateOf(iso))) / 86_400_000,
  );
  if (days === 1) return m["mockups.comments.whenYesterday"]();
  if (days !== 0) {
    return m["mockups.comments.whenOn"]({
      date: format.date(iso, { day: "numeric", month: "short" }).replace(/\.$/, ""),
    });
  }
  const hour = Number(format.time(iso, { hour: "numeric", hourCycle: "h23" }).replace(/\D/g, ""));
  if (hour < 12) return m["mockups.comments.whenMorning"]();
  return hour < 18 ? m["mockups.comments.whenAfternoon"]() : m["mockups.comments.whenEvening"]();
}

const WORDS: CSSProperties = {
  margin: 0,
  fontSize: 14,
  lineHeight: "20.6px",
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
};
const MUTED: CSSProperties = { color: "var(--ko-muted)", fontWeight: 400 };
const HEADING: CSSProperties = {
  margin: "4px 0 12px",
  fontSize: 13,
  lineHeight: "18px",
  fontWeight: 600,
  color: "var(--ko-muted)",
};
const LIST: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 10,
  margin: 0,
  padding: 0,
  listStyle: "none",
};

/** One word or answer of a thread: the avatar, "Marie · hier · point 1", the words. */
function Said({
  author,
  fallback,
  details,
  text,
  action,
}: {
  author: string | null;
  fallback: string;
  details: readonly string[];
  text: string;
  /** What the team may do on the thread, at the end of its first line. */
  action?: ReactNode;
}) {
  const name = firstName(author) ?? fallback;
  return (
    <div style={{ display: "flex", gap: 10 }}>
      <span
        aria-hidden="true"
        className="ko-shell-avatar"
        data-tone={avatarToneOf(author ?? fallback)}
        style={{ inlineSize: 28, blockSize: 28, fontSize: 11, flex: "none" }}
      >
        {initialsOf(author ?? fallback)}
      </span>
      <div style={{ display: "flex", flexDirection: "column", minInlineSize: 0, flex: 1 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
          <p style={{ margin: 0, fontSize: 14, lineHeight: "23px", flex: 1, minInlineSize: 0 }}>
            <b style={{ fontWeight: 700 }}>{name}</b>
            {details.map((detail) => (
              <span key={detail} style={MUTED}>
                {" · "}
                {detail}
              </span>
            ))}
          </p>
          {action}
        </div>
        <p dir="auto" style={WORDS}>
          {text}
        </p>
      </div>
    </div>
  );
}

const SUPPORT_SELECT = { phone: "phone", desktop: "desktop", tablet: "tablet" } as const;

/** "Répondre" under the selected thread: Enter sends; the field empties once it is sent. */
function ReplyField({
  thread,
  client,
  onSent,
  m,
}: {
  thread: CommentThread;
  client: string;
  onSent(): void;
  m: Messages;
}) {
  const { projectId, call } = useModuleHost();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const send = () => {
    if (busy || text.trim() === "") return;
    setBusy(true);
    setFailed(false);
    call("mockups.reply", { projectId, commentId: thread.id, text }).then(
      () => {
        setBusy(false);
        setText("");
        onSent();
      },
      () => {
        setBusy(false);
        setFailed(true);
      },
    );
  };
  return (
    <div style={{ marginBlockStart: 14 }}>
      <input
        data-reply={thread.id}
        value={text}
        placeholder={m["mockups.comments.reply"]()}
        aria-label={m["mockups.comments.replyTo"]({
          person: firstName(thread.author) ?? client,
          number: thread.number,
        })}
        aria-busy={busy || undefined}
        readOnly={busy}
        maxLength={2000}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault();
            send();
          }
        }}
        style={{
          boxSizing: "border-box",
          inlineSize: "100%",
          blockSize: 38,
          paddingInline: 12,
          border: "1px solid var(--ko-border-strong)",
          borderRadius: 10,
          background: "var(--ko-raised)",
          color: "var(--ko-text)",
          font: "inherit",
          fontSize: 14,
        }}
      />
      {failed ? (
        <p role="alert" style={{ margin: "6px 0 0", fontSize: 13, color: "var(--ko-danger-text)" }}>
          {m["mockups.comments.replyFailed"]()}
        </p>
      ) : null}
    </div>
  );
}

/** "Résoudre" or "Rouvrir" at the end of a thread's first line, for the team. */
function ResolveButton({
  thread,
  onChanged,
  m,
}: {
  thread: CommentThread;
  onChanged(): void;
  m: Messages;
}) {
  const { projectId, call } = useModuleHost();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const resolved = thread.resolved !== null;
  return (
    <>
      <button
        type="button"
        data-resolve={thread.id}
        aria-busy={busy || undefined}
        aria-label={`${resolved ? m["mockups.comments.reopen"]() : m["mockups.comments.resolve"]()}, ${m["mockups.comments.point"]({ number: thread.number })}`}
        onClick={() => {
          if (busy) return;
          setBusy(true);
          setFailed(false);
          call("mockups.resolveComment", {
            projectId,
            commentId: thread.id,
            resolved: !resolved,
          }).then(
            () => {
              setBusy(false);
              onChanged();
            },
            () => {
              setBusy(false);
              setFailed(true);
            },
          );
        }}
        style={{
          flex: "none",
          padding: 0,
          border: 0,
          background: "transparent",
          color: "var(--ko-muted)",
          font: "inherit",
          fontSize: 13,
          lineHeight: "20px",
          textDecoration: "underline",
          textUnderlineOffset: 3,
          cursor: "pointer",
        }}
      >
        {resolved ? m["mockups.comments.reopen"]() : m["mockups.comments.resolve"]()}
      </button>
      {failed ? (
        <span role="alert" style={{ fontSize: 13, color: "var(--ko-danger-text)" }}>
          {m["mockups.comments.resolveFailed"]()}
        </span>
      ) : null}
    </>
  );
}

/** One thread: her word, the team's answers, then "Répondre" when it is the selected one. */
function ThreadItem({
  thread,
  client,
  shown,
  selected,
  previous,
  canAnswer,
  onSelect,
  onChanged,
  m,
}: {
  thread: CommentThread;
  client: string;
  shown: SupportId;
  selected: boolean;
  previous: boolean;
  canAnswer: boolean;
  onSelect(thread: CommentThread): void;
  onChanged(): void;
  m: Messages;
}) {
  const now = useNow();
  const format = useFormat();
  const details = [
    whenWords(m, thread.at, format, now),
    m["mockups.comments.point"]({ number: thread.number }),
    ...(thread.support !== shown
      ? [m["mockups.comments.onSupport"]({ support: SUPPORT_SELECT[thread.support] })]
      : []),
    ...(previous ? [m["mockups.comments.version"]({ revision: thread.revision })] : []),
  ];
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the pin on the canvas and the reply field reach it with the keyboard.
    <li
      data-thread={thread.id}
      data-selected={selected || undefined}
      onClick={() => !selected && onSelect(thread)}
      style={{ display: "flex", flexDirection: "column", gap: 10 }}
    >
      <Said
        author={thread.author}
        fallback={client}
        details={details}
        text={thread.text}
        action={canAnswer ? <ResolveButton thread={thread} onChanged={onChanged} m={m} /> : null}
      />
      {thread.replies.map((reply) => (
        <Said
          key={reply.id}
          author={reply.author}
          fallback={client}
          details={[whenWords(m, reply.at, format, now)]}
          text={reply.text}
        />
      ))}
      {thread.resolved ? (
        <p
          style={{
            margin: 0,
            paddingInlineStart: 38,
            fontSize: 13,
            lineHeight: "18px",
            color: "var(--ko-muted)",
          }}
        >
          {thread.resolved.by
            ? m["mockups.comments.resolvedBy"]({
                person: firstName(thread.resolved.by) ?? thread.resolved.by,
              })
            : m["mockups.comments.resolved"]()}
        </p>
      ) : null}
      {selected && canAnswer && !thread.resolved ? (
        <div style={{ marginBlockStart: -10 }}>
          <ReplyField thread={thread} client={client} onSent={onChanged} m={m} />
        </div>
      ) : null}
    </li>
  );
}

/**
 * The Avis tab (KO-809, board FinMaquettesAvis): the client's pinned words on the current revision, numbered as their
 * pins on the canvas, each with the team's answers and, under the selected one, `Répondre`; the resolved ones after,
 * then the changes she asked (KO-808), then the words left on an earlier revision whose element is gone
 * (`Sur une version précédente`). A press on a pin selects its thread; a press on a thread selects it (and shows its
 * support).
 */
export function CommentsTab({
  comments,
  requests,
  revision,
  client,
  shown,
  selected,
  onSelect,
  m,
}: {
  comments: CommentsState;
  /** The changes she asked (KO-808), newest first. */
  requests: MockupRead["requests"];
  revision: number;
  client: string;
  shown: SupportId;
  /** The selected thread's id. */
  selected: string | null;
  onSelect(thread: CommentThread): void;
  m: Messages;
}) {
  const data = comments.kind === "read" ? comments.data : null;
  const reload = comments.kind === "read" ? comments.reload : () => undefined;
  const threads = data?.threads ?? [];
  const open = threads.filter((thread) => thread.current && !thread.resolved);
  const resolved = threads.filter((thread) => thread.current && thread.resolved);
  const previous = threads.filter((thread) => !thread.current);
  const canAnswer = data?.canAnswer ?? false;
  const item = (thread: CommentThread, before: boolean) => (
    <ThreadItem
      key={thread.id}
      thread={thread}
      client={client}
      shown={shown}
      selected={thread.id === selected}
      previous={before}
      canAnswer={canAnswer}
      onSelect={onSelect}
      onChanged={reload}
      m={m}
    />
  );
  return (
    <div
      data-comments=""
      style={{ display: "flex", flexDirection: "column", marginBlockStart: -3 }}
    >
      {comments.kind === "failed" ? (
        <p
          role="alert"
          style={{ margin: "0 0 16px", fontSize: 14, color: "var(--ko-danger-text)" }}
        >
          {m["mockups.comments.failed"]({ client })}{" "}
          <button
            type="button"
            onClick={comments.retry}
            style={{
              padding: 0,
              border: 0,
              background: "transparent",
              color: "var(--ko-text)",
              font: "inherit",
              textDecoration: "underline",
              cursor: "pointer",
            }}
          >
            {m["mockups.load.retry"]()}
          </button>
        </p>
      ) : null}
      {open.length + resolved.length > 0 ? (
        <ul
          aria-label={m["mockups.comments.threads"]({ client })}
          style={{ ...LIST, marginBlockEnd: 13 }}
        >
          {open.map((thread) => item(thread, false))}
          {resolved.map((thread) => item(thread, false))}
        </ul>
      ) : null}
      {requests.length > 0 ? (
        <ChangeRequests requests={requests} revision={revision} client={client} m={m} />
      ) : null}
      {previous.length > 0 ? (
        <section aria-label={m["mockups.comments.previous"]()} style={{ marginBlockEnd: 16 }}>
          <h3 style={HEADING}>{m["mockups.comments.previous"]()}</h3>
          <ul style={LIST}>{previous.map((thread) => item(thread, true))}</ul>
        </section>
      ) : null}
    </div>
  );
}
