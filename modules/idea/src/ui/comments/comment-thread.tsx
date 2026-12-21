import { DateTime, useFormat } from "@koklo/ui";
import type { CSSProperties } from "react";
import type { CommentView } from "../../operations/comments.ts";
import { initialsOf } from "./use-comments.ts";

const ROW: CSSProperties = { display: "flex", gap: 12 };
const MARK: CSSProperties = {
  flex: "0 0 auto",
  inlineSize: 32,
  blockSize: 32,
  borderRadius: 16,
  color: "#fff",
  fontWeight: 600,
  fontSize: 12,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};
const WHO: CSSProperties = { fontSize: 14 };
// The text is shown as it was written: line breaks kept, nothing read as markup (React puts it in as text).
const BODY: CSSProperties = {
  fontSize: 15,
  lineHeight: 1.5,
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
};

/** The colours of the two sides' marks: the client's (the board's teal) and the agency's. */
const COLORS = { client: "#0e7490", team: "#7c3aed" } as const;

/**
 * One message of a thread: a round mark, who wrote it and when, the text. `author` is the name the server gave
 * (display name, never an address); `fallback` is said when there is none (a former member, an unnamed person).
 */
export function CommentMessage({
  comment,
  author,
}: {
  comment: CommentView;
  /** What the message is signed with. */
  author: string;
}) {
  const format = useFormat();
  const day = { year: "numeric", month: "numeric", day: "numeric" } as const;
  // Today's messages show the time alone (the board's "11:40"); older ones say the day too.
  const today = format.date(comment.createdAt, day) === format.date(new Date(), day);
  return (
    <div style={ROW}>
      <span aria-hidden="true" style={{ ...MARK, background: COLORS[comment.side] }}>
        {initialsOf(author)}
      </span>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2, minInlineSize: 0 }}>
        <span style={WHO}>
          <b style={{ fontWeight: 600 }}>{author}</b>{" "}
          <span style={{ color: "var(--ko-muted)" }}>
            ·{" "}
            <DateTime
              value={comment.createdAt}
              part={today ? "time" : "dateTime"}
              options={
                today
                  ? { hour: "2-digit", minute: "2-digit" }
                  : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }
              }
            />
          </span>
        </span>
        {/* dir="auto": a message in Arabic or Hebrew reads right to left whatever the page does. */}
        <span dir="auto" style={BODY}>
          {comment.body}
        </span>
      </div>
    </div>
  );
}

/** The threads of a list of comments: each comment that opens one, then the messages under it, oldest first. */
export function threadsOf(
  comments: readonly CommentView[],
): { root: CommentView; replies: CommentView[] }[] {
  return comments
    .filter((comment) => comment.parentId === null)
    .map((root) => ({
      root,
      replies: comments.filter((comment) => comment.parentId === root.id),
    }));
}
