import { PROPOSAL_OVER_LIMIT_REASON, type ProposalCard, type ProposalOutput } from "@koklo/kit";
import { type ReactNode, useId, useRef, useState } from "react";
import { Button } from "./button.tsx";
import { Modal } from "./modal.tsx";
import { ProposalCard as ProposalCardView } from "./proposal-card.tsx";
import { Segmented } from "./segmented.tsx";

export interface ProposalDialogLabels {
  title: string;
  subtitle?: string;
  close: string;
  /** Accessible name of the depth choice, and its two options. */
  depth: string;
  essential: string;
  complete: string;
  /** What the person wants, free text. */
  request: string;
  requestHint?: string;
  /** "Sources (facultatif)": shown only when `sources` are offered. */
  sources: string;
  run: string;
  running: string;
  /** "Aller plus loin": a new run that adds to what is already proposed. */
  goFurther: string;
  /** The kind of change shown in purple on each card: "Page proposée". */
  kind: string;
  note: string;
  dismiss: string;
  edit: string;
  accept: string;
  why: string;
  /** "Accept all {count}": the number is given, the text is the host's (ICU plural). */
  acceptAll: (count: number) => string;
  /** The edit form of a card. */
  editTitle: string;
  editBody: string;
  accepted: string;
  dismissedHeading: string;
  restore: string;
  questions: string;
  leftOut: string;
  /** The reason `over-limit` of what the proportion rule kept aside. */
  overLimit: string;
  /** Shown when the call failed; the dialog keeps what was typed. */
  failed: string;
  nothing: string;
}

export interface ProposalSource {
  id: string;
  label: string;
  /** The text handed to Koklo (data, never an instruction). */
  text: string;
}

export interface ProposalRunInput {
  request: string;
  depth: "essential" | "complete";
  sources: string[];
  alreadyProposed: string[];
}

export interface ProposalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  labels: ProposalDialogLabels;
  /** Calls the module's `propose` operation. */
  run: (input: ProposalRunInput) => Promise<ProposalOutput>;
  /** Calls the card's accept operation (`card.accept.operation` with `card.accept.input`). */
  accept: (accept: ProposalCard["accept"]) => Promise<void>;
  /** Project content the person may add. */
  sources?: readonly ProposalSource[];
  /** Where it applies, on each card: "Idée › Besoin". */
  context?: ReactNode;
  container?: HTMLElement | null;
}

/**
 * What an edited card sends: the card's accept input with the original title and body replaced by the person's text,
 * wherever the module put them. The module only gave `output(item)`; the screen needs no code of the module.
 */
export function editedAccept(
  card: ProposalCard,
  edit: { title: string; body: string },
): ProposalCard["accept"] {
  const swap = (value: unknown): unknown => {
    if (value === card.title) return edit.title;
    if (value === card.body) return edit.body;
    if (Array.isArray(value)) return value.map(swap);
    if (typeof value === "object" && value !== null)
      return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, swap(inner)]));
    return value;
  };
  return {
    operation: card.accept.operation,
    input: swap(card.accept.input) as Record<string, unknown>,
  };
}

type CardState = "pending" | "accepted" | "dismissed";

interface Shown {
  card: ProposalCard;
  state: CardState;
  edit?: { title: string; body: string } | undefined;
  failed?: boolean | undefined;
}

/** The run and what the person does with the cards: one place for the state, so the views stay plain. */
function useProposal(
  run: ProposalDialogProps["run"],
  accept: ProposalDialogProps["accept"],
  pickedTexts: () => string[],
) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [answer, setAnswer] = useState<ProposalOutput | null>(null);
  const [cards, setCards] = useState<Shown[]>([]);
  const counter = useRef(0);

  const patch = (id: string, changes: Partial<Shown>) =>
    setCards((current) =>
      current.map((shown) => (shown.card.id === id ? { ...shown, ...changes } : shown)),
    );

  async function start(input: Pick<ProposalRunInput, "request" | "depth">, further: boolean) {
    setBusy(true);
    setFailed(false);
    try {
      const output = await run({
        ...input,
        sources: pickedTexts(),
        alreadyProposed: further ? cards.map((shown) => shown.card.title) : [],
      });
      setAnswer(output);
      const fresh = output.items.map((card): Shown => {
        counter.current += 1;
        return { card: { ...card, id: `${counter.current}` }, state: "pending" };
      });
      setCards((current) => (further ? [...current, ...fresh] : fresh));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function acceptOne(shown: Shown) {
    const call = shown.edit ? editedAccept(shown.card, shown.edit) : shown.card.accept;
    try {
      await accept(call);
      patch(shown.card.id, { state: "accepted", failed: false });
    } catch {
      patch(shown.card.id, { failed: true });
    }
  }

  async function acceptAll() {
    setBusy(true);
    for (const shown of cards.filter((entry) => entry.state === "pending")) await acceptOne(shown);
    setBusy(false);
  }

  return { busy, failed, answer, cards, patch, start, acceptOne, acceptAll };
}

type Proposal = ReturnType<typeof useProposal>;

function CardBody({
  shown,
  labels,
  patch,
}: {
  shown: Shown;
  labels: ProposalDialogLabels;
  patch: Proposal["patch"];
}) {
  const { edit, card } = shown;
  if (!edit) {
    return (
      <>
        <strong className="ko-propose__card-title">{card.title}</strong>
        <p className="ko-propose__card-body">{card.body}</p>
      </>
    );
  }
  return (
    <div className="ko-propose__edit">
      <input
        className="ko-propose__input"
        aria-label={labels.editTitle}
        value={edit.title}
        onChange={(event) => patch(card.id, { edit: { ...edit, title: event.target.value } })}
      />
      <textarea
        className="ko-propose__input"
        aria-label={labels.editBody}
        rows={4}
        value={edit.body}
        onChange={(event) => patch(card.id, { edit: { ...edit, body: event.target.value } })}
      />
    </div>
  );
}

function Cards({
  proposal,
  labels,
  context,
}: {
  proposal: Proposal;
  labels: ProposalDialogLabels;
  context: ReactNode;
}) {
  const { cards, patch, acceptOne, acceptAll, busy } = proposal;
  const pending = cards.filter((shown) => shown.state === "pending");
  const accepted = cards.filter((shown) => shown.state === "accepted");
  const dismissed = cards.filter((shown) => shown.state === "dismissed");
  return (
    <>
      {cards.length === 0 ? <p className="ko-propose__empty">{labels.nothing}</p> : null}
      {pending.length > 1 ? (
        <div className="ko-propose__all">
          <Button size="sm" variant="primary" disabled={busy} onClick={() => void acceptAll()}>
            {labels.acceptAll(pending.length)}
          </Button>
        </div>
      ) : null}
      <ul className="ko-propose__cards">
        {pending.map((shown) => (
          <li key={shown.card.id}>
            <ProposalCardView
              context={context}
              kind={labels.kind}
              reason={shown.card.why}
              note={shown.failed ? labels.failed : labels.note}
              labels={labels}
              onDismiss={() => patch(shown.card.id, { state: "dismissed" })}
              onEdit={() =>
                patch(shown.card.id, {
                  edit: shown.edit ?? { title: shown.card.title, body: shown.card.body },
                })
              }
              onAccept={() => void acceptOne(shown)}
            >
              <CardBody shown={shown} labels={labels} patch={patch} />
            </ProposalCardView>
          </li>
        ))}
      </ul>
      {accepted.length > 0 ? (
        <ul className="ko-propose__done">
          {accepted.map((shown) => (
            <li key={shown.card.id}>
              {labels.accepted} · {shown.edit?.title ?? shown.card.title}
            </li>
          ))}
        </ul>
      ) : null}
      {dismissed.length > 0 ? (
        <section className="ko-propose__section">
          <h3>{labels.dismissedHeading}</h3>
          <ul>
            {dismissed.map((shown) => (
              <li key={shown.card.id} className="ko-propose__line">
                <span>{shown.card.title}</span>
                <Button
                  size="sm"
                  variant="quiet"
                  onClick={() => patch(shown.card.id, { state: "pending" })}
                >
                  {labels.restore}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** Koklo's questions and what it left aside: the reason `over-limit` is a message, any other is shown as given. */
function Aside({ answer, labels }: { answer: ProposalOutput; labels: ProposalDialogLabels }) {
  return (
    <>
      {answer.questions.length > 0 ? (
        <section className="ko-propose__section">
          <h3>{labels.questions}</h3>
          <ul>
            {answer.questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {answer.leftOut.length > 0 ? (
        <section className="ko-propose__section">
          <h3>{labels.leftOut}</h3>
          <ul>
            {answer.leftOut.map((entry) => (
              <li key={`${entry.title}:${entry.reason}`}>
                <strong>{entry.title}</strong>
                {" · "}
                {entry.reason === PROPOSAL_OVER_LIMIT_REASON ? labels.overLimit : entry.reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function Sources({
  sources,
  picked,
  onPick,
  legend,
}: {
  sources: readonly ProposalSource[];
  picked: readonly string[];
  onPick: (next: readonly string[]) => void;
  legend: string;
}) {
  if (sources.length === 0) return null;
  return (
    <fieldset className="ko-propose__sources">
      <legend>{legend}</legend>
      {sources.map((source) => (
        <label key={source.id} className="ko-propose__source">
          <input
            type="checkbox"
            checked={picked.includes(source.id)}
            onChange={(event) =>
              onPick(
                event.target.checked
                  ? [...picked, source.id]
                  : picked.filter((id) => id !== source.id),
              )
            }
          />
          {source.label}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * "Propose with Koklo", the same for every module (KO-208; boards FinIdeeProposition, FinCadrageProposer): depth,
 * optional sources, run, then a card per proposal to dismiss, edit or accept, "Accept all", Koklo's questions and what
 * it left aside. It only calls the two functions it is given: nothing is written but by an accept.
 */
export function ProposalDialog({
  open,
  onOpenChange,
  labels,
  run,
  accept,
  sources = [],
  context,
  container,
}: ProposalDialogProps) {
  const [request, setRequest] = useState("");
  const [depth, setDepth] = useState<"essential" | "complete">("essential");
  const [picked, setPicked] = useState<readonly string[]>([]);
  const requestId = useId();
  const requestRef = useRef<HTMLTextAreaElement>(null);
  const proposal = useProposal(run, accept, () =>
    sources.filter((source) => picked.includes(source.id)).map((source) => source.text),
  );
  const { busy, failed, answer, cards } = proposal;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={labels.title}
      subtitle={labels.subtitle}
      glyph="auto_awesome"
      closeLabel={labels.close}
      container={container}
      initialFocus={requestRef}
      className="ko-propose"
    >
      <form
        className="ko-propose__form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void proposal.start({ request, depth }, false);
        }}
      >
        <label className="ko-propose__field" htmlFor={requestId}>
          {labels.request}
        </label>
        <textarea
          ref={requestRef}
          id={requestId}
          className="ko-propose__input"
          rows={3}
          value={request}
          placeholder={labels.requestHint}
          maxLength={4000}
          onChange={(event) => setRequest(event.target.value)}
        />
        <Segmented
          label={labels.depth}
          value={depth}
          onValueChange={(value) => setDepth(value === "complete" ? "complete" : "essential")}
          options={[
            { value: "essential", label: labels.essential },
            { value: "complete", label: labels.complete },
          ]}
        />
        <Sources sources={sources} picked={picked} onPick={setPicked} legend={labels.sources} />
        <div className="ko-propose__actions">
          <Button type="submit" variant="koklo" icon="auto_awesome" disabled={busy}>
            {busy ? labels.running : labels.run}
          </Button>
        </div>
      </form>
      <div className="ko-propose__result" aria-live="polite">
        {failed ? (
          <p className="ko-propose__alert" role="alert">
            {labels.failed}
          </p>
        ) : null}
        {answer?.status === "refused" ? (
          <p className="ko-propose__alert" role="alert">
            {answer.message}
          </p>
        ) : null}
        {answer?.status === "proposal" ? (
          <>
            {answer.notices.map((notice) => (
              <p key={notice} className="ko-propose__notice">
                {notice}
              </p>
            ))}
            <Cards proposal={proposal} labels={labels} context={context ?? labels.title} />
            <Aside answer={answer} labels={labels} />
            {cards.length > 0 ? (
              <div className="ko-propose__actions">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void proposal.start({ request, depth }, true)}
                >
                  {labels.goFurther}
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </Modal>
  );
}
