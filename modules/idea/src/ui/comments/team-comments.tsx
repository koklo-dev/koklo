import { useModuleHost } from "@koklo/shell";
import { Badge, Button, Icon } from "@koklo/ui";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { CommentView } from "../../operations/comments.ts";
import type { Messages } from "../app/labels.ts";
import { CommentForm } from "./comment-form.tsx";
import { CommentMessage, threadsOf } from "./comment-thread.tsx";

const SECTION: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 12,
  paddingBlockStart: 4,
};

/** Read by screen readers, not seen: the live region that announces a sent answer. */
const SR_ONLY: CSSProperties = {
  position: "absolute",
  inlineSize: 1,
  blockSize: 1,
  margin: -1,
  padding: 0,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
};

/** The name a comment is shown with on the team's side: the client's display name, or "the client". */
export const clientNameOf = (comment: CommentView, m: Messages): string =>
  comment.author ?? m["idea.comments.aClient"]();

/** The chip of the page's header: who commented and waits for an answer, or nothing when every thread is answered. */
export function CommentedChip({ comments, m }: { comments: readonly CommentView[]; m: Messages }) {
  const open = threadsOf(comments).find(({ root }) => root.status === "open");
  return open ? (
    <Badge tone="changed">
      {m["idea.comments.chipCommented"]({ person: clientNameOf(open.root, m) })}
    </Badge>
  ) : null;
}

/**
 * What the team sees under a page (board FinIdeeCommentaire): the client's comments with the answers, and a form to
 * answer. The answer is signed with the name of whoever writes it; the form says who will read it. `reply` writes the
 * answer; `onAnswered` reads the comments again.
 */
export function TeamComments({
  comments,
  m,
  errorOf,
  onAnswered,
}: {
  comments: readonly CommentView[];
  m: Messages;
  errorOf(error: unknown): string;
  onAnswered(): Promise<void>;
}) {
  const host = useModuleHost();
  const threads = threadsOf(comments);
  const [replying, setReplying] = useState<string | null>(null);
  const [answered, setAnswered] = useState<string | null>(null);
  const openers = useRef(new Map<string, HTMLButtonElement>());
  // The form is gone with its fields once it closes: the focus goes back to the button that opened it.
  const back = useRef<string | null>(null);
  useEffect(() => {
    if (replying !== null || back.current === null) return;
    openers.current.get(back.current)?.focus();
    back.current = null;
  }, [replying]);
  const close = (id: string) => {
    back.current = id;
    setReplying(null);
  };
  if (threads.length === 0) return null;
  return (
    <section aria-label={m["idea.comments.title"]()} style={SECTION}>
      <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{m["idea.comments.title"]()}</h2>
      {/* Mounted from the start: a region added together with its text is not always announced. */}
      <p role="status" style={SR_ONLY}>
        {answered === null ? "" : m["idea.comments.answered"]()}
      </p>
      {threads.map(({ root, replies }) => {
        const client = clientNameOf(root, m);
        return (
          <div key={root.id} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {[root, ...replies].map((message) => (
              <CommentMessage
                key={message.id}
                comment={message}
                author={
                  message.side === "client" ? client : (message.author ?? m["idea.client.team"]())
                }
              />
            ))}
            {replying === root.id ? (
              <CommentForm
                m={m}
                labels={{
                  label: m["idea.comments.replyLabel"](),
                  help: m["idea.comments.replyHelp"]({ person: client }),
                  send: m["idea.comments.sendReply"](),
                  sending: m["idea.comments.sendingReply"](),
                  cancel: m["idea.comments.cancel"](),
                }}
                submit={(body) =>
                  host
                    .call("idea.replyComment", {
                      projectId: host.projectId,
                      commentId: root.id,
                      body,
                    })
                    .then(() => onAnswered())
                }
                errorOf={errorOf}
                onDone={() => {
                  setAnswered(root.id);
                  close(root.id);
                }}
                onCancel={() => close(root.id)}
              />
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Button
                  size="sm"
                  ref={(node) => {
                    if (node) openers.current.set(root.id, node);
                    else openers.current.delete(root.id);
                  }}
                  onClick={() => {
                    setAnswered(null);
                    setReplying(root.id);
                  }}
                >
                  {m["idea.comments.reply"]({ person: client })}
                </Button>
                {root.status === "answered" ? (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 14,
                      color: "var(--ko-muted)",
                    }}
                  >
                    <Icon name="check" size={16} />
                    {m["idea.comments.answered"]()}
                  </span>
                ) : null}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
