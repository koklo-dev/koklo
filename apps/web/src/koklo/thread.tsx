import type { KokloContext, KokloSuggestion } from "@koklo/contract";
import { Button, Icon, ProposalCard, useAnnounce } from "@koklo/ui";
import { useEffect, useRef, useState } from "react";
import { callOperation } from "../lib/api.ts";
import { useMessages, useTranslate } from "../lib/i18n.tsx";
import { useProposalErrorText, useProposalLabels } from "../lib/proposal-labels.ts";
import { type Decision, useCardDecision } from "./card-decision.ts";
import { ClientCommentCard, ClientKokloUnavailable, type ClientKokloView } from "./client-card.tsx";
import { FunctionalNext, FunctionalQuestions } from "./functional-run.tsx";
import { keysOf } from "./groups.ts";
import { KokloMarkdown } from "./markdown.tsx";
import { humanize, rowsOf, sentenceOf } from "./readable.ts";
import { type ChatMessage, useKokloChat } from "./use-koklo-chat.ts";
import "./koklo.css";

/** What a tool part of a message holds, as Koklo's tools answer (`AgentToolResult` of `@koklo/contract/agent`). */
interface ToolPart {
  readonly type: string;
  readonly state?: string;
  readonly output?: {
    readonly status?: string;
    /** The operation's sentence from the registry. */
    readonly summary?: string;
    readonly card?: {
      readonly confirmationId: string;
      readonly operationId: string;
      readonly summary?: string;
      readonly status?: string;
      readonly input?: unknown;
    };
  };
}

/** What a confirmation card holds and how the person decided, drawn the same for a request and a prepared change. */
function CardView({
  title,
  rows,
  question,
  decision,
  said,
  failed,
  busy,
  approve,
  deny,
  onDecide,
}: {
  title: string;
  rows: readonly { label: string; value: string }[];
  question: string;
  decision: Decision;
  /** What the card says once decided. */
  said: string | null;
  failed: string | null;
  busy: boolean;
  approve: string;
  deny: string;
  onDecide(approved: boolean): void;
}) {
  const m = useMessages();
  return (
    <article className="ko-chat-card" aria-label={title}>
      <header className="ko-chat-card__head">
        <Icon name="auto_awesome" size={16} />
        <span>{m["web.koklo.confirmTitle"]()}</span>
      </header>
      <div className="ko-chat-card__body">
        <strong className="ko-chat-card__operation">{title}</strong>
        {rows.map((row) => (
          <div key={row.label} className="ko-chat-card__row">
            <span className="ko-chat-card__key">{row.label}</span>
            <span>{row.value}</span>
          </div>
        ))}
        {decision === null ? <p className="ko-chat-card__question">{question}</p> : null}
      </div>
      <footer className="ko-chat-card__foot">
        {decision !== null ? (
          <span role="status">{said}</span>
        ) : (
          <>
            <Button
              size="sm"
              variant="primary"
              aria-disabled={busy || undefined}
              onClick={() => onDecide(true)}
            >
              {approve}
            </Button>
            <Button
              size="sm"
              variant="quiet"
              aria-disabled={busy || undefined}
              onClick={() => onDecide(false)}
            >
              {deny}
            </Button>
            {failed ? (
              <span role="alert" className="ko-chat-card__failed">
                {failed}
              </span>
            ) : null}
          </>
        )}
      </footer>
    </article>
  );
}

/**
 * An irreversible operation Koklo asked for (FinKokloPleinEcran's card): nothing has gone yet. The buttons are the
 * person's own call (`agents.approveConfirmation` or `agents.denyConfirmation`, on the screen door); the decision is then
 * told to Koklo in the thread, whose next identical call runs the operation once.
 */
function ConfirmationCard({
  card,
  onDecided,
}: {
  card: NonNullable<NonNullable<ToolPart["output"]>["card"]>;
  onDecided(approved: boolean): void;
}) {
  const m = useMessages();
  const { decision, failed, busy, decide } = useCardDecision(card, onDecided);
  const said = {
    approved: "web.koklo.confirmApproved",
    sent: "web.koklo.confirmApproved",
    failed: "web.koklo.confirmRunFailed",
    denied: "web.koklo.confirmDenied",
    expired: "web.koklo.confirmExpired",
  } as const;
  return (
    <CardView
      title={sentenceOf(card.summary, card.operationId)}
      rows={rowsOf(card.input, { yes: m["web.koklo.valueYes"](), no: m["web.koklo.valueNo"]() })}
      question={m["web.koklo.confirmQuestion"]()}
      decision={decision}
      said={decision === null ? null : m[said[decision]]()}
      failed={failed ? m["web.koklo.confirmFailed"]() : null}
      busy={busy}
      approve={m["web.koklo.confirmApprove"]()}
      deny={m["web.koklo.confirmDeny"]()}
      onDecide={(approved) => void decide(approved)}
    />
  );
}

/** Where a chip's change runs: the conversation it was suggested in, on the server (KO-505). */
interface SuggestionPlace {
  readonly projectId: string;
  /** The conversation the thread is in now. */
  readonly conversationId: () => string | undefined;
}

/**
 * A change Koklo suggested as a chip (KO-505), prepared as a confirmation card once the person pressed it. Nothing has
 * run: "Confirmer" asks the server to run the change it stored under Koklo's answer (`koklo.runSuggestion`, on the
 * screen door, as the person, her permission checked again); the server then writes Koklo's note into the
 * conversation, so the chip is not offered again, even after a reload. "Annuler" runs nothing.
 */
function PreparedCard({
  suggestion,
  place,
  onDone,
}: {
  suggestion: KokloSuggestion & { operation: NonNullable<KokloSuggestion["operation"]> };
  place: SuggestionPlace;
  /** The change ran: Koklo's note, as the server wrote it into the conversation. */
  onDone(note: string): void;
}) {
  const m = useMessages();
  const errorText = useProposalErrorText();
  const { operation } = suggestion;
  const [decision, setDecision] = useState<Decision>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const decide = async (approved: boolean) => {
    if (busy) return;
    if (!approved) {
      setDecision("denied");
      return;
    }
    const conversationId = place.conversationId();
    if (!conversationId) {
      setFailed(m["web.koklo.preparedFailed"]());
      return;
    }
    setBusy(true);
    try {
      const result = await callOperation<{ note: string }>("koklo.runSuggestion", {
        projectId: place.projectId,
        conversationId,
        label: suggestion.label,
      });
      setDecision("sent");
      onDone(result.note);
    } catch (error) {
      setFailed(errorText(error) ?? m["web.koklo.preparedFailed"]());
    } finally {
      setBusy(false);
    }
  };
  return (
    <CardView
      title={sentenceOf(operation.summary, operation.id)}
      rows={rowsOf(operation.input, {
        yes: m["web.koklo.valueYes"](),
        no: m["web.koklo.valueNo"](),
      })}
      question={
        operation.effect === "irreversible"
          ? m["web.koklo.confirmQuestion"]()
          : m["web.koklo.preparedQuestion"]()
      }
      decision={decision}
      said={
        decision === "sent"
          ? m["web.koklo.preparedDone"]()
          : decision === "denied"
            ? m["web.koklo.preparedCancelled"]()
            : null
      }
      failed={failed}
      busy={busy}
      approve={m["web.koklo.confirmApprove"]()}
      deny={m["web.koklo.preparedCancel"]()}
      onDecide={(approved) => void decide(approved)}
    />
  );
}

/** The suggestions Koklo attached to a message with `koklo.suggest` (KO-505), as its tool gave them back. */
export function suggestionsOfMessage(message: ChatMessage): KokloSuggestion[] {
  return message.parts.flatMap((part) => {
    if (part.type !== SUGGEST_PART) return [];
    const output = (part as { output?: { status?: string; output?: { suggestions?: unknown } } })
      .output;
    const listed = output?.status === "done" ? output.output?.suggestions : undefined;
    return Array.isArray(listed) ? (listed as KokloSuggestion[]) : [];
  });
}

/** The tool part of `koklo.suggest` in a message (the agent's tool `koklo_suggest`). */
const SUGGEST_PART = "tool-koklo_suggest";

/**
 * The chips under Koklo's answer (KO-505, FinKokloACoteRelecture). A reply chip sends exactly its words as the person's
 * next message; a change chip shows its operation as a confirmation card, which runs it only with her click. Shown under
 * the last answer only, once it is whole: a change that ran adds Koklo's note after it (stored by the server), so its
 * chips are gone for good.
 */
function AgentSuggestions({
  suggestions,
  place,
  onSay,
  onNote,
  onChanged,
}: {
  suggestions: readonly KokloSuggestion[];
  place: SuggestionPlace;
  onSay(text: string): void;
  onNote(text: string): void;
  onChanged(): void;
}) {
  const m = useMessages();
  const [prepared, setPrepared] = useState<KokloSuggestion | null>(null);
  const left = suggestions.filter((item) => item.label !== prepared?.label);
  return (
    <>
      {left.length > 0 ? (
        <ul className="ko-chat-suggestions" data-agent aria-label={m["web.koklo.suggestions"]()}>
          {left.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                className="ko-chat-chip"
                onClick={() => {
                  if (item.operation) setPrepared(item);
                  else onSay(item.label);
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {prepared?.operation ? (
        <PreparedCard
          key={prepared.label}
          suggestion={{ ...prepared, operation: prepared.operation }}
          place={place}
          onDone={(note) => {
            // The windows read again what the change touched (the Review's counts), then Koklo's note closes the chips.
            onChanged();
            onNote(note);
          }}
        />
      ) : null}
    </>
  );
}

interface ProposalData {
  readonly items: readonly { title: string; body: string; why: string }[];
}

/** Koklo's proposals in the thread: the shared card; its three actions are said to Koklo in the next message. */
function ThreadProposal({
  data,
  onSay,
  onEdit,
}: {
  data: ProposalData;
  onSay(text: string): void;
  onEdit(text: string): void;
}) {
  const m = useMessages();
  const labels = useProposalLabels();
  const [gone, setGone] = useState<ReadonlySet<number>>(new Set());
  const keys = keysOf(data.items.map((item) => item.title));
  return (
    <>
      {data.items.map((item, index) =>
        gone.has(index) ? null : (
          <ProposalCard
            key={keys[index]}
            context={m["web.koklo.proposalContext"]()}
            kind={m["web.koklo.proposalKind"]()}
            reason={item.why}
            labels={labels}
            note={m["web.propose.note"]()}
            onDismiss={() => setGone((all) => new Set([...all, index]))}
            onEdit={() => onEdit(m["web.koklo.proposalEdit"]({ title: item.title }))}
            onAccept={() => onSay(m["web.koklo.proposalAccept"]({ title: item.title }))}
          >
            <strong>{item.title}</strong>
            <p>{item.body}</p>
          </ProposalCard>
        ),
      )}
    </>
  );
}

function AssistantText({ text, streaming }: { text: string; streaming: boolean }) {
  const m = useMessages();
  const announce = useAnnounce();
  const said = useRef<string | null>(streaming ? null : text);
  // Shown as it comes, said once it is whole, so a screen reader does not read every word as it lands (KO-025).
  useEffect(() => {
    if (streaming || said.current === text) return;
    said.current = text;
    if (text) announce(text);
  }, [announce, streaming, text]);
  return (
    <div className="ko-chat-text" aria-busy={streaming || undefined}>
      <KokloMarkdown text={text} tableLabel={m["web.koklo.table"]()} />
    </div>
  );
}

function MessageView({
  message,
  streaming,
  latest,
  projectId,
  conversationId,
  client,
  onSay,
  onEdit,
  onNote,
  onChanged,
  onApproved,
}: {
  message: ChatMessage;
  streaming: boolean;
  /** The last message of the thread: what it offers to do is still open. */
  latest: boolean;
  projectId: string;
  conversationId: () => string | undefined;
  client: ClientKokloView | undefined;
  onSay(text: string): void;
  onEdit(text: string): void;
  onNote(text: string): void;
  /** Something the windows show changed through Koklo: they read it again. */
  onChanged(): void;
  /** The person approved a confirmation card: Koklo runs it on its next turn. */
  onApproved(): void;
}) {
  const m = useMessages();
  const suggestions = message.role === "assistant" ? suggestionsOfMessage(message) : [];
  if (message.role === "user") {
    const text = message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
    return <div className="ko-chat-user">{text}</div>;
  }
  return (
    <>
      {message.parts.map((part, index) => {
        const key = `${message.id}:${index}`;
        if (part.type === "text") {
          return part.text === "" ? null : (
            <AssistantText key={key} text={part.text} streaming={streaming} />
          );
        }
        if (part.type === "data-proposal") {
          return (
            <ThreadProposal
              key={key}
              data={(part as unknown as { data: ProposalData }).data}
              onSay={onSay}
              onEdit={onEdit}
            />
          );
        }
        if (part.type === "data-functional-next" && latest) {
          const { data } = part as unknown as { data: { runId: string } };
          return (
            <FunctionalNext key={key} projectId={projectId} runId={data.runId} onNote={onNote} />
          );
        }
        if (part.type === "data-functional-questions" && latest) {
          const { data } = part as unknown as {
            data: { runId: string; questions: readonly string[] };
          };
          return <FunctionalQuestions key={key} projectId={projectId} {...data} onNote={onNote} />;
        }
        // Koklo's suggestions are drawn once, under the whole answer.
        if (part.type === SUGGEST_PART) return null;
        if (part.type.startsWith("tool-")) {
          const tool = part as unknown as ToolPart;
          const output = tool.output;
          if (output?.status === "confirmation" && output.card) {
            // A client reads the message Koklo prepared for the team in her own words, never an operation's description.
            if (client?.messageOperations.has(output.card.operationId)) {
              return (
                <ClientCommentCard
                  key={key}
                  card={output.card}
                  client={client}
                  onEdit={() => onEdit(m["web.koklo.client.editMessage"]())}
                  // The server sent (or closed) the request on her click and wrote its own sentence: no model turn.
                  onDecided={(_approved, result) => {
                    if (result?.outcome === "done") onChanged();
                    if (result?.note) onNote(result.note);
                  }}
                />
              );
            }
            return (
              <ConfirmationCard
                key={key}
                card={output.card}
                onDecided={(approved) => {
                  if (approved) onApproved();
                  onSay(m[approved ? "web.koklo.approvedMessage" : "web.koklo.deniedMessage"]());
                }}
              />
            );
          }
          if (tool.state === "output-available" || tool.state === "output-error") {
            const failed = tool.state === "output-error" || output?.status === "error";
            return (
              <div key={key} className="ko-chat-step" data-failed={failed || undefined}>
                <Icon name={failed ? "error" : "check"} size={14} />
                {m[failed ? "web.koklo.stepFailed" : "web.koklo.stepDone"]({
                  operation: sentenceOf(output?.summary, humanize(tool.type)),
                })}
              </div>
            );
          }
        }
        return null;
      })}
      {latest && !streaming && suggestions.length > 0 ? (
        <AgentSuggestions
          suggestions={suggestions}
          place={{ projectId, conversationId }}
          onSay={onSay}
          onNote={onNote}
          onChanged={onChanged}
        />
      ) : null}
    </>
  );
}

export interface ThreadProps {
  readonly projectId: string;
  readonly conversationId: string | undefined;
  readonly initialMessages: ChatMessage[];
  readonly context: () => KokloContext | undefined;
  readonly expanded: boolean;
  /** The conversation exists now; a refused message is replaced by what the server kept of it. */
  readonly onStarted: (conversationId: string, refused: boolean) => void;
  readonly onFinished: () => void;
  /** The page the person is on, to offer to rephrase it. */
  readonly hasPage: boolean;
  /** Raised each time the input should take focus (a new conversation, the panel enlarged or shrunk). */
  readonly focusRequest: number;
  /** Set when the person is a client of the agency (KO-308): her words, her suggestions, her card. */
  readonly client?: ClientKokloView | undefined;
  /**
   * Koklo changed something the windows show (a suggested change confirmed, an approved card run): the host reads it
   * again (`ModuleHost.changed`). Absent where nothing is read again.
   */
  readonly onChanged?: (() => void) | undefined;
}

/** One conversation with Koklo: the thread (centred at 720 px in full screen) and its composer. */
export function Thread(props: ThreadProps) {
  const m = useMessages();
  const translate = useTranslate();
  // An approved card runs on Koklo's next turn: once that turn is over, the windows read again what it changed.
  const approved = useRef(false);
  const changed = () => props.onChanged?.();
  const { messages, sendMessage, status, stop, error, retry, addNote, conversationId } =
    useKokloChat({
      projectId: props.projectId,
      conversationId: props.conversationId,
      context: props.context,
      initialMessages: props.initialMessages,
      onStarted: (id, refused) => {
        props.onStarted(id, refused);
      },
      onFinished: () => {
        if (approved.current) {
          approved.current = false;
          changed();
        }
        props.onFinished();
      },
    });
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const working = status === "submitted" || status === "streaming";
  // biome-ignore lint/correctness/useExhaustiveDependencies: the effect scrolls whenever the thread grows or changes state
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [messages, status]);
  const say = (text: string) => {
    if (!working) void sendMessage({ text });
  };
  const send = (event: React.FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (text === "" || working) return;
    setDraft("");
    say(text);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: focus is taken when the request is raised, not on every render
  useEffect(() => {
    if (props.focusRequest > 0) input.current?.focus();
  }, [props.focusRequest]);
  const failure = error ? failureText(error, translate, m) : undefined;
  const last = messages.at(-1);
  const suggestions = suggestionsOf(m, {
    client: props.client,
    hasPage: props.hasPage,
    messages,
    working,
  });
  return (
    <section className="ko-chat-thread" aria-label={m["web.koklo.thread"]()}>
      <div className="ko-chat-scroll">
        <div className="ko-chat-column" data-wide={props.expanded || undefined}>
          {messages.map((message) => (
            <MessageView
              key={message.id}
              message={message}
              streaming={working && message === last && message.role === "assistant"}
              latest={message === last}
              projectId={props.projectId}
              conversationId={conversationId}
              client={props.client}
              onSay={say}
              onNote={addNote}
              onChanged={changed}
              onApproved={() => {
                approved.current = true;
              }}
              onEdit={(text) => {
                setDraft(text);
                input.current?.focus();
              }}
            />
          ))}
          {status === "submitted" ? (
            <div className="ko-chat-wait" role="status">
              {m["web.koklo.thinking"]()}
            </div>
          ) : null}
          {failure && props.client && UNAVAILABLE_KEYS.has(failureKey(error) ?? "") ? (
            // Koklo cannot answer (no key, budget spent): the same plain sentence as when it is known beforehand.
            <ClientKokloUnavailable onOpenIdea={props.client.openIdea} />
          ) : failure ? (
            <div className="ko-chat-error" role="alert">
              <span>{failure}</span>
              <Button size="sm" variant="quiet" onClick={() => void retry()}>
                {m["web.koklo.retry"]()}
              </Button>
            </div>
          ) : null}
          {suggestions.length > 0 ? (
            <div className="ko-chat-suggestions">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion.label}
                  type="button"
                  className="ko-chat-chip"
                  onClick={() => say(suggestion.say)}
                >
                  {suggestion.label}
                </button>
              ))}
            </div>
          ) : null}
          <div ref={end} />
        </div>
      </div>
      <form className="ko-chat-form" data-wide={props.expanded || undefined} onSubmit={send}>
        <label htmlFor="koklo-input" className="ko-visually-hidden">
          {m["web.koklo.write"]()}
        </label>
        <input
          id="koklo-input"
          ref={input}
          value={draft}
          placeholder={m["web.koklo.write"]()}
          autoComplete="off"
          maxLength={8000}
          onChange={(event) => setDraft(event.target.value)}
        />
        {working ? (
          <button
            type="button"
            className="ko-chat-send"
            aria-label={m["web.koklo.stop"]()}
            title={m["web.koklo.stop"]()}
            onClick={() => void stop()}
          >
            <Icon name="stop" size={18} />
          </button>
        ) : (
          <button
            type="submit"
            className="ko-chat-send"
            aria-label={m["web.koklo.send"]()}
            title={m["web.koklo.send"]()}
            disabled={draft.trim() === ""}
          >
            <Icon name="arrow_upward" size={18} />
          </button>
        )}
      </form>
    </section>
  );
}

interface Suggestion {
  readonly label: string;
  readonly say: string;
}

/**
 * The chips under the thread. The team's: rephrase the open page, where the project stands. A client's (KO-308): read the
 * idea with her contact, write to the team; once Koklo answered, only the way to write to the team stays, unless Koklo
 * is waiting for her on a card.
 */
function suggestionsOf(
  m: ReturnType<typeof useMessages>,
  state: {
    client: ClientKokloView | undefined;
    hasPage: boolean;
    messages: readonly ChatMessage[];
    working: boolean;
  },
): Suggestion[] {
  const { client, messages } = state;
  if (!client) {
    if (messages.length > 0) return [];
    return [
      ...(state.hasPage
        ? [{ label: m["web.koklo.suggestRephrase"](), say: m["web.koklo.suggestRephrase"]() }]
        : []),
      { label: m["web.koklo.suggestWhere"](), say: m["web.koklo.suggestWhere"]() },
    ];
  }
  const write = {
    label: m["web.koklo.client.suggestWrite"](),
    say: m["web.koklo.client.suggestWrite"](),
  };
  if (messages.length === 0) {
    const contact = client.contact ?? "";
    const review = client.contact
      ? "web.koklo.client.suggestReview"
      : "web.koklo.client.suggestReviewTeam";
    const reviewSay = client.contact
      ? "web.koklo.client.reviewMessage"
      : "web.koklo.client.reviewMessageTeam";
    return [{ label: m[review]({ contact }), say: m[reviewSay]({ contact }) }, write];
  }
  const answer = messages.at(-1);
  const waiting = answer?.parts.some(
    (part) =>
      part.type.startsWith("tool-") &&
      (part as { output?: { status?: string } }).output?.status === "confirmation",
  );
  return state.working || answer?.role !== "assistant" || waiting ? [] : [write];
}

/** The messages of the server that mean Koklo cannot answer a client: told in her own plain sentence. */
const UNAVAILABLE_KEYS: ReadonlySet<string> = new Set([
  "kit.error.kokloClientUnavailable",
  "kit.error.kokloClientRested",
]);

/** The key of the server's own message in a failed stream, when it sent one. */
function failureKey(error: Error | undefined): string | undefined {
  try {
    const body = JSON.parse(error?.message ?? "") as { key?: unknown };
    return typeof body.key === "string" ? body.key : undefined;
  } catch {
    return undefined;
  }
}

/** What the person reads when the stream failed: the server's own message key when it sent one. */
function failureText(
  error: Error,
  translate: ReturnType<typeof useTranslate>,
  m: ReturnType<typeof useMessages>,
): string {
  try {
    const body = JSON.parse(error.message) as { key?: string; params?: Record<string, string> };
    if (typeof body.key === "string") return translate(body.key, body.params ?? {});
  } catch {
    // Not a message of the server: the generic sentence below.
  }
  return m["web.koklo.error"]();
}
