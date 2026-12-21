import { bindMessages, type ClientAttentionItem } from "@koklo/kit";
import { ideaMessages } from "../../messages.ts";

/** The part of a comment (`idea.comments`) that tells what waits for her. */
interface Seen {
  readonly id: string;
  readonly parentId: string | null;
  readonly page: string;
  readonly status: string;
  readonly side: string;
  readonly author: string | null;
  readonly createdAt: string;
}

const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/**
 * The page of the idea that waits for her opinion (KO-307): a thread whose last word is the team's. Her own comment
 * waits for the team, not for her; a page nobody commented on asks nothing yet (approving a page is a later ticket).
 * One line for the idea, saying how many pages and who answered last, opening the oldest of them.
 */
export default function ideaAttention(output: unknown, locale: string): ClientAttentionItem[] {
  const comments: readonly Seen[] =
    (output as { comments?: readonly Seen[] } | null)?.comments ?? [];
  const m = bindMessages(ideaMessages, locale);
  const waiting = comments.filter(
    (c) => c.parentId === null && c.side === "client" && c.status === "answered",
  );
  const first = [...waiting].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  if (!first) return [];
  const answers = comments
    .filter(
      (c) => c.side === "team" && c.parentId !== null && waiting.some((w) => w.id === c.parentId),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const by = answers[0]?.author ? firstNameOf(answers[0].author) : "";
  return [
    {
      id: "idea-review",
      path: first.page === "besoin" ? "/" : `/${first.page}`,
      title: by ? m["idea.client.waitingBy"]({ name: by }) : m["idea.client.waiting"](),
      detail: m["idea.client.waitingPages"]({ count: new Set(waiting.map((c) => c.page)).size }),
      icon: "menu_book",
      action: m["idea.client.waitingRead"](),
    },
  ];
}
