import { bindMessages } from "@koklo/kit";
import { type AppWindowProps, useModuleHost } from "@koklo/shell";
import { Badge, Button, Icon, Modal, useFormat } from "@koklo/ui";
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { elisionOf } from "../../domain/comments.ts";
import { type IdeaPageState, isIdeaPageId } from "../../domain/pages.ts";
import { ideaMessages } from "../../messages.ts";
import { pageOfPath, TITLES } from "../app/labels.ts";
import { CommentForm } from "../comments/comment-form.tsx";
import { CommentMessage, threadsOf } from "../comments/comment-thread.tsx";
import { commentErrorText } from "../comments/error-text.ts";
import { useComments } from "../comments/use-comments.ts";

const PAGE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 20,
  maxInlineSize: 800,
  padding: "24px 40px",
};
const BANNER: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  padding: "12px 14px 12px 16px",
  borderRadius: 16,
  background: "var(--ko-chip)",
  fontSize: "var(--ko-text-small)",
  lineHeight: 1.45,
};
const TITLE: CSSProperties = {
  margin: 0,
  fontSize: 30,
  fontWeight: "var(--ko-weight-semibold)" as CSSProperties["fontWeight"],
  letterSpacing: "var(--ko-tracking-heading)",
  lineHeight: "var(--ko-leading-tight)",
  outline: "none",
};
const META: CSSProperties = {
  margin: "6px 0 0",
  fontSize: "var(--ko-text-small)",
  color: "var(--ko-muted)",
};
const MUTED: CSSProperties = { margin: 0, color: "var(--ko-muted)" };

interface IdeaOut {
  pages: IdeaPageState[];
  published: { version: number; publishedAt: string } | null;
}

type Load =
  | { readonly phase: "loading" }
  | { readonly phase: "failed" }
  | { readonly phase: "ready"; readonly idea: IdeaOut };

/** The paragraphs of a page's text: blank lines separate them; the text is shown as text, never as markup. */
const paragraphsOf = (text: string): string[] =>
  text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter((part) => part !== "");

/**
 * "Votre projet › Votre idée" (KO-307, boards FinMarieIdee and FinMarieIdeeSombre): the idea as the team published it,
 * read-only, one page at a time, with the client's comments under it and the question "Cette page vous convient ?".
 * The comment goes to the team as a whole (the screen says so, with the agency's name from the server); the answer
 * is signed by whoever wrote it. A Viewer reads and sees no comment button. Drafts are never here: `idea.get` gives
 * the client side the published pages only.
 */
export default function ClientIdeaScreen({ path }: AppWindowProps) {
  const format = useFormat();
  const { locale } = format;
  const m = useMemo(() => bindMessages(ideaMessages, locale), [locale]);
  const host = useModuleHost();
  const id = pageOfPath(path);
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  const comments = useComments();
  // biome-ignore lint/correctness/useExhaustiveDependencies: the dependency is the retry counter
  useEffect(() => {
    if (!host.projectId) return;
    let live = true;
    if (loadedFor.current !== null && loadedFor.current !== id) moved.current = true;
    loadedFor.current = id;
    setLoad({ phase: "loading" });
    host.call<IdeaOut>("idea.get", { projectId: host.projectId }).then(
      (idea) => live && setLoad({ phase: "ready", idea }),
      () => live && setLoad({ phase: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [host, attempt, id]);
  const [writing, setWriting] = useState<{ inReplyTo?: string } | null>(null);
  const [sent, setSent] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const [focusTitle, setFocusTitle] = useState(0);
  // The page being read when the last load started, and whether the reader moved to another since.
  const loadedFor = useRef<string | null>(null);
  const moved = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const ready = comments.state.phase === "ready" ? comments.state : undefined;
  const page =
    load.phase === "ready" ? load.idea.pages.find((entry) => entry.id === id) : undefined;
  const shown = page !== undefined;
  // The message of the page one left ("sent to the team") is not about this one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `id` is the trigger
  useEffect(() => setSent(false), [id]);
  // Reading another page loads it again; once it is there the focus goes to its title, where a reader starts.
  useEffect(() => {
    if (load.phase === "ready" && shown && moved.current) {
      moved.current = false;
      title.current?.focus();
    }
  }, [load, shown]);
  // After a sent follow-up the button it was written from is gone: the focus goes to the title too.
  useEffect(() => {
    if (focusTitle > 0) title.current?.focus();
  }, [focusTitle]);
  const threads = threadsOf(ready?.comments.filter((comment) => comment.page === id) ?? []);
  const waiting = threads.some(({ root }) => root.status === "answered");
  const errorText = useMemo(() => commentErrorText(host, m), [host, m]);
  const agency = ready?.agency ?? "";
  const elide = elisionOf(agency);
  const pageTitle = isIdeaPageId(id) ? m[TITLES[id]]() : "";
  const published = load.phase === "ready" ? load.idea.published : null;
  const open = (inReplyTo?: string) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSent(false);
    setWriting(inReplyTo ? { inReplyTo } : {});
  };
  return (
    <div style={PAGE}>
      {load.phase === "loading" ? (
        <p role="status" style={MUTED}>
          {m["idea.client.loading"]()}
        </p>
      ) : null}
      {load.phase === "failed" ? (
        <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span>{m["idea.page.loadFailed"]()}</span>
          <Button size="sm" onClick={() => setAttempt((count) => count + 1)}>
            {m["idea.page.retry"]()}
          </Button>
        </div>
      ) : null}
      {load.phase === "ready" && !published ? (
        <p style={MUTED}>{m["idea.client.notPublished"]()}</p>
      ) : null}
      {load.phase === "ready" && published ? (
        <>
          {agency ? (
            <div style={BANNER}>
              <Icon name="waving_hand" size={20} />
              <span>{m["idea.client.banner"]({ agency, elide })}</span>
            </div>
          ) : null}
          {page ? (
            <>
              <div>
                <header
                  style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 }}
                >
                  <h1 ref={title} tabIndex={-1} style={TITLE}>
                    {pageTitle}
                  </h1>
                  {waiting ? (
                    <Badge tone="changed">{m["idea.client.chipWaiting"]()}</Badge>
                  ) : threads.length > 0 ? (
                    <Badge>{m["idea.client.chipSent"]()}</Badge>
                  ) : null}
                </header>
                <p style={META}>
                  {m["idea.client.published"]({
                    date: format.date(published.publishedAt, { day: "numeric", month: "short" }),
                  })}
                </p>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {paragraphsOf(page.contentMd).map((text, index) => (
                  <p
                    // Two paragraphs may read the same: the text cannot be the key, and the list never reorders.
                    // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of paragraphs
                    key={index}
                    style={{ margin: 0, fontSize: 17, lineHeight: 1.6, whiteSpace: "pre-wrap" }}
                  >
                    {text}
                  </p>
                ))}
              </div>
              {threads.length > 0 ? (
                <section
                  aria-label={m["idea.comments.title"]()}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                    paddingBlockStart: 4,
                  }}
                >
                  <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
                    {m["idea.comments.title"]()}
                  </h2>
                  {threads.map(({ root, replies }) => (
                    <div
                      key={root.id}
                      style={{ display: "flex", flexDirection: "column", gap: 12 }}
                    >
                      {[root, ...replies].map((message) => (
                        <CommentMessage
                          key={message.id}
                          comment={message}
                          author={
                            message.author ??
                            (message.mine ? m["idea.client.you"]() : m["idea.client.team"]())
                          }
                        />
                      ))}
                      {root.status === "answered" && ready?.canComment ? (
                        <div>
                          <Button size="sm" onClick={() => open(root.id)}>
                            {m["idea.client.followUp"]()}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </section>
              ) : null}
              {sent ? (
                <p role="status" style={MUTED}>
                  {m["idea.client.sentStatus"]()}
                </p>
              ) : null}
              {ready?.canComment ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    paddingBlockStart: 16,
                    borderBlockStart: "1px solid var(--ko-border)",
                  }}
                >
                  <span style={{ flex: 1, fontSize: 14, color: "var(--ko-muted)" }}>
                    {m["idea.client.ask"]()}
                  </span>
                  <Button onClick={() => open()}>{m["idea.client.comment"]()}</Button>
                </div>
              ) : ready ? (
                <p style={{ ...MUTED, fontSize: 14 }}>{m["idea.client.readOnly"]()}</p>
              ) : null}
            </>
          ) : (
            <p>{m["idea.client.empty"]()}</p>
          )}
        </>
      ) : null}
      {comments.state.phase === "failed" && load.phase === "ready" ? (
        <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span>{m["idea.comments.loadFailed"]()}</span>
          <Button size="sm" onClick={comments.reload}>
            {m["idea.page.retry"]()}
          </Button>
        </div>
      ) : null}
      <Modal
        open={writing !== null}
        onOpenChange={(next) => {
          if (!next) {
            setWriting(null);
            opener.current?.focus();
          }
        }}
        title={m["idea.client.commentTitle"]({ page: pageTitle })}
        glyph="chat_bubble"
        closeLabel={m["idea.client.close"]()}
        width={540}
      >
        <CommentForm
          m={m}
          labels={{
            label: m["idea.client.commentLabel"](),
            help: m["idea.client.toTeam"]({ agency, elide }),
            send: m["idea.client.send"](),
            sending: m["idea.client.sending"](),
            cancel: m["idea.client.cancel"](),
          }}
          submit={(body) =>
            host
              .call("idea.comment", {
                projectId: host.projectId,
                page: id,
                body,
                ...(writing?.inReplyTo ? { inReplyTo: writing.inReplyTo } : {}),
              })
              .then(() => comments.refresh())
          }
          errorOf={errorText}
          onDone={() => {
            const followUp = writing?.inReplyTo !== undefined;
            setWriting(null);
            setSent(true);
            // A follow-up closes its thread's button: the focus moves to the page, not to nothing.
            if (followUp) setFocusTitle((count) => count + 1);
            else opener.current?.focus();
          }}
          onCancel={() => setWriting(null)}
        />
      </Modal>
    </div>
  );
}
