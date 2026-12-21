import { Button, Icon } from "@koklo/ui";
import { useMessages } from "../lib/i18n.tsx";
import { type CardOutcome, useCardDecision } from "./card-decision.ts";

/** What the client's Koklo knows about her screen: whom she writes to and the name of each page of the idea. */
export interface ClientKokloView {
  /** Her contact at the agency, as the desktop names them; null when nobody shared the project with her. */
  readonly contact: string | null;
  /** The name of an idea page in her language. */
  readonly pageLabel: (page: string) => string;
  /** The operations Koklo prepares as a message for the team (`apps[].client.koklo.message`), shown as her card. */
  readonly messageOperations: ReadonlySet<string>;
  /** Opens the app where she writes to the team herself. */
  readonly openIdea: () => void;
}

/**
 * What she sees when Koklo cannot answer (no AI set up for the agency, or its month's budget spent): a plain sentence,
 * never a word about keys or money, and the way to write to the team from her idea.
 */
export function ClientKokloUnavailable({ onOpenIdea }: { onOpenIdea(): void }) {
  const m = useMessages();
  return (
    <div className="stack">
      <p role="status">{m["web.koklo.client.unavailable"]()}</p>
      <Button size="sm" variant="primary" onClick={onOpenIdea}>
        {m["web.koklo.client.openIdea"]()}
      </Button>
    </div>
  );
}

interface CommentCard {
  readonly confirmationId: string;
  readonly status?: string;
  readonly input?: unknown;
}

/** The page, the words and the thread of the comment Koklo prepared: what she reads before deciding (as the server stores it). */
function commentOf(input: unknown): { page: string; body: string; reply: boolean } {
  const fields = (input ?? {}) as { page?: unknown; body?: unknown; inReplyTo?: unknown };
  return {
    page: typeof fields.page === "string" ? fields.page : "",
    body: typeof fields.body === "string" ? fields.body : "",
    reply: typeof fields.inReplyTo === "string" && fields.inReplyTo !== "",
  };
}

/**
 * The comment Koklo prepared for the team (FinMarieIdeeKoklo's "Préparé par Koklo · rien n'est parti"): her words and the
 * page they are about, in plain text. Nothing has gone: her click sends it, and the server sends exactly the text shown
 * here, as it stored it (no model runs after her click). It goes to the team as a whole, never to a named person.
 */
export function ClientCommentCard({
  card,
  client,
  onDecided,
  onEdit,
}: {
  card: CommentCard;
  client: ClientKokloView;
  onDecided(approved: boolean, outcome: CardOutcome | undefined): void;
  onEdit(): void;
}) {
  const m = useMessages();
  const { decision, failed, busy, decide } = useCardDecision(card, onDecided);
  const { page, body, reply } = commentOf(card.input);
  const said = {
    approved: "web.koklo.client.cardApproved",
    sent: "web.koklo.client.cardSent",
    failed: "web.koklo.client.cardFailed",
    denied: "web.koklo.client.cardDenied",
    expired: "web.koklo.client.cardExpired",
  } as const;
  // "Change" closes this request first, so the old card can never be sent later; then the composer takes her words.
  const edit = async () => {
    if (await decide(false)) onEdit();
  };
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
        {reply ? (
          <div className="ko-chat-card__row">
            <span className="ko-chat-card__key">{m["web.koklo.client.cardThread"]()}</span>
            <span>{m["web.koklo.client.cardThreadValue"]()}</span>
          </div>
        ) : null}
        <div className="ko-chat-card__row">
          <span className="ko-chat-card__key">{m["web.koklo.client.cardTo"]()}</span>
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
            <Button
              size="sm"
              variant="quiet"
              aria-disabled={busy || undefined}
              onClick={() => void edit()}
            >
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
