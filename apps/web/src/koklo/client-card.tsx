import { Button, Icon } from "@koklo/ui";
import { useMessages } from "../lib/i18n.tsx";
import { useCardDecision } from "./card-decision.ts";

/** What the client's Koklo knows about her screen: whom she writes to and the name of each page of the idea. */
export interface ClientKokloView {
  /** Her contact at the agency, as the desktop names them; null when nobody shared the project with her. */
  readonly contact: string | null;
  /** The name of an idea page in her language. */
  readonly pageLabel: (page: string) => string;
}

interface CommentCard {
  readonly confirmationId: string;
  readonly status?: string;
  readonly input?: unknown;
}

/** The page and the words of the comment Koklo prepared: what she reads before deciding. */
function commentOf(input: unknown): { page: string; body: string } {
  const fields = (input ?? {}) as { page?: unknown; body?: unknown };
  return {
    page: typeof fields.page === "string" ? fields.page : "",
    body: typeof fields.body === "string" ? fields.body : "",
  };
}

/**
 * The comment Koklo prepared for the team (FinMarieIdeeKoklo's "Préparé par Koklo · rien n'est parti"): her words and the
 * page they are about, in plain text. Nothing has gone: the comment is posted only when she sends it, and what reaches
 * the team is this very text (the server runs the same call once, after her decision).
 */
export function ClientCommentCard({
  card,
  client,
  onDecided,
  onEdit,
}: {
  card: CommentCard;
  client: ClientKokloView;
  onDecided(approved: boolean): void;
  onEdit(): void;
}) {
  const m = useMessages();
  const { decision, failed, busy, decide } = useCardDecision(card, onDecided);
  const { page, body } = commentOf(card.input);
  const said = {
    approved: "web.koklo.client.cardApproved",
    denied: "web.koklo.client.cardDenied",
    expired: "web.koklo.client.cardExpired",
  } as const;
  return (
    <article className="ko-chat-card" aria-label={m["web.koklo.client.cardLabel"]()}>
      <header className="ko-chat-card__head">
        <Icon name="auto_awesome" size={16} />
        <span>{m["web.koklo.client.cardHead"]()}</span>
      </header>
      <div className="ko-chat-card__body">
        {page ? (
          <div className="ko-chat-card__row">
            <span className="ko-chat-card__key">{m["web.koklo.client.cardPage"]()}</span>
            <span>{client.pageLabel(page)}</span>
          </div>
        ) : null}
        <div className="ko-chat-card__row">
          <span className="ko-chat-card__key">
            {m[client.contact ? "web.koklo.client.cardTo" : "web.koklo.client.cardToTeam"]({
              contact: client.contact ?? "",
            })}
          </span>
          <span className="ko-chat-card__message">{body}</span>
        </div>
      </div>
      <footer className="ko-chat-card__foot">
        {decision !== null ? (
          <span role="status">{m[said[decision]]()}</span>
        ) : (
          <>
            <Button
              size="sm"
              variant="primary"
              aria-disabled={busy || undefined}
              onClick={() => void decide(true)}
            >
              {m["web.koklo.client.cardSend"]()}
            </Button>
            <Button size="sm" variant="quiet" aria-disabled={busy || undefined} onClick={onEdit}>
              {m["web.koklo.client.cardEdit"]()}
            </Button>
            <Button
              size="sm"
              variant="quiet"
              aria-disabled={busy || undefined}
              onClick={() => void decide(false)}
            >
              {m["web.koklo.client.cardDeny"]()}
            </Button>
            {failed ? (
              <span role="alert" className="ko-chat-card__failed">
                {m["web.koklo.confirmFailed"]()}
              </span>
            ) : null}
          </>
        )}
      </footer>
    </article>
  );
}
