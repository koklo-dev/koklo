import { PROPOSAL_OVER_LIMIT_REASON, type ProposalCard, type ProposalOutput } from "@koklo/kit";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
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
  /** "Accept all {count}": the number is given, the text is the host's (an ICU plural in its catalog). */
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
  /** Shown when the run failed and the server gave no message of its own; the dialog keeps what was typed. */
  runFailed: string;
  /** Shown on a card whose accept failed and the server gave no message of its own; the card stays pending. */
  acceptFailed: string;
  /** Heading of the list of proposals: where focus goes once the last card has been accepted or dismissed. */
  proposals: string;
  /** Leaves the edit of a card, keeping the original. */
  cancelEdit: string;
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
  /**
   * The person's edit of a card, sent back so the module rebuilds the accept call (`output`): the server answers with
   * that one item and its call, and asks Koklo nothing.
   */
  edited?: { key?: string; title: string; body: string; why: string };
}

export interface ProposalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  labels: ProposalDialogLabels;
  /** Calls the module's `propose` operation. */
  run: (input: ProposalRunInput) => Promise<ProposalOutput>;
  /** Calls the card's accept operation (`card.accept.operation` with `card.accept.input`). */
  accept: (accept: ProposalCard["accept"]) => Promise<void>;
  /**
   * The text of a failed call, when the server gave one in the person's language (a Kit error's message key, ADR 0007);
   * undefined falls back to the dialog's own `runFailed` and `acceptFailed`.
   */
  errorText?: (error: unknown) => string | undefined;
  /**
   * Called when the person dismisses a card, for a module that keeps that choice (the idea sets the page aside). The card
   * leaves the list at once; if the call fails it comes back with the failure. Not called for the edited text.
   */
  onDismiss?: (card: ProposalCard) => Promise<void>;
  /** Called when the person restores a dismissed card (undoes `onDismiss`); if it fails the card stays dismissed. */
  onRestore?: (card: ProposalCard) => Promise<void>;
  /**
   * For a module whose server cap is below what the depths and "go further" are for (the idea proposes at most four
   * pages): the depth choice and "go further" are not shown, since they would change nothing.
   */
  singlePass?: boolean;
  /** Project content the person may add. */
  sources?: readonly ProposalSource[];
  /** Where it applies, on each card: "Idée › Besoin". */
  context?: ReactNode;
  container?: HTMLElement | null;
}

type CardState = "pending" | "accepted" | "dismissed";

interface Shown {
  card: ProposalCard;
  state: CardState;
  edit?: { title: string; body: string } | undefined;
  /** Why the last accept failed, in the person's language. */
  failure?: string | undefined;
  /** Its accept is running. */
  saving?: boolean | undefined;
  /**
   * It was dismissed and restored: the module's dismiss and restore changed what its accept call was built against
   * (the page's version), so the call it came with is stale and is rebuilt by the module before saving.
   */
  restored?: boolean | undefined;
}

/** Where focus goes once the card it was on has left the list: the next card, the one before, or the list's heading. */
type FocusTarget = { readonly id: string | "heading" };

/** Keys that stay unique when Koklo repeats a text: the text and how many times it came before. */
function uniqueKeysOf<T extends { title: string; reason: string }>(
  entries: readonly T[],
): { key: string; entry: T }[] {
  return uniqueKeys(entries.map((entry) => `${entry.title}:${entry.reason}`)).map(
    ({ key }, position) => ({ key, entry: entries[position] as T }),
  );
}

function uniqueKeys(texts: readonly string[]): { key: string; text: string }[] {
  const seen = new Map<string, number>();
  return texts.map((text) => {
    const count = seen.get(text) ?? 0;
    seen.set(text, count + 1);
    return { key: `${text}#${count}`, text };
  });
}

/** The run and what the person does with the cards: one place for the state, so the views stay plain. */
function useProposal(
  props: Pick<ProposalDialogProps, "run" | "accept" | "errorText" | "onDismiss" | "onRestore">,
  labels: ProposalDialogLabels,
  pickedTexts: () => string[],
) {
  const { run, accept, errorText, onDismiss, onRestore } = props;
  // "run": Koklo is thinking; "accept": a card is being saved. One call at a time: nothing else starts meanwhile.
  const [working, setWorking] = useState<"run" | "accept" | null>(null);
  const workingRef = useRef(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [answer, setAnswer] = useState<ProposalOutput | null>(null);
  const [cards, setCards] = useState<Shown[]>([]);
  const [focus, setFocus] = useState<FocusTarget | null>(null);
  const counter = useRef(0);
  const depthRef = useRef<ProposalRunInput["depth"]>("essential");

  const patch = (id: string, changes: Partial<Shown>) =>
    setCards((current) =>
      current.map((shown) => (shown.card.id === id ? { ...shown, ...changes } : shown)),
    );

  /** Runs one call at a time; a second click while it runs does nothing. */
  async function alone(kind: "run" | "accept", work: () => Promise<void>) {
    if (workingRef.current) return;
    workingRef.current = true;
    setWorking(kind);
    try {
      await work();
    } finally {
      workingRef.current = false;
      setWorking(null);
    }
  }

  async function start(input: Pick<ProposalRunInput, "request" | "depth">, further: boolean) {
    await alone("run", async () => {
      depthRef.current = input.depth;
      setFailure(null);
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
      } catch (error) {
        setFailure(errorText?.(error) ?? labels.runFailed);
      }
    });
  }

  /**
   * The call that saves a card: the one it came with, or, for an edited or a restored card, the one the module rebuilds
   * (a restored card is rebuilt from its own, unchanged text).
   */
  async function callOf(shown: Shown): Promise<ProposalCard["accept"]> {
    if (!shown.edit && !shown.restored) return shown.card.accept;
    const rebuilt = await run({
      request: "",
      depth: depthRef.current,
      sources: [],
      alreadyProposed: [],
      edited: {
        ...(shown.card.key ? { key: shown.card.key } : {}),
        title: shown.edit?.title ?? shown.card.title,
        body: shown.edit?.body ?? shown.card.body,
        why: shown.card.why,
      },
    });
    const call = rebuilt.items[0]?.accept;
    if (!call) throw new Error("The edited card came back without an accept call.");
    return call;
  }

  async function save(shown: Shown) {
    patch(shown.card.id, { saving: true, failure: undefined });
    try {
      await accept(await callOf(shown));
      patch(shown.card.id, { state: "accepted", saving: false });
    } catch (error) {
      patch(shown.card.id, { saving: false, failure: errorText?.(error) ?? labels.acceptFailed });
    }
  }

  /** Where focus goes when `id` leaves the pending cards. */
  function focusAfter(id: string) {
    const pending = cards.filter((shown) => shown.state === "pending");
    const index = pending.findIndex((shown) => shown.card.id === id);
    const next = pending[index + 1] ?? pending[index - 1];
    setFocus({ id: next ? next.card.id : "heading" });
  }

  async function acceptOne(shown: Shown) {
    await alone("accept", async () => {
      await save(shown);
      focusAfter(shown.card.id);
    });
  }

  async function acceptAll() {
    await alone("accept", async () => {
      for (const shown of cards.filter((entry) => entry.state === "pending")) await save(shown);
      setFocus({ id: "heading" });
    });
  }

  function dismiss(id: string) {
    focusAfter(id);
    patch(id, { state: "dismissed" });
    const shown = cards.find((entry) => entry.card.id === id);
    if (!shown || !onDismiss) return;
    onDismiss(shown.card).catch((error: unknown) => {
      patch(id, { state: "pending", failure: errorText?.(error) ?? labels.acceptFailed });
      setFocus({ id });
    });
  }

  function restore(id: string) {
    const shown = cards.find((entry) => entry.card.id === id);
    const back = () => {
      patch(id, { state: "pending", failure: undefined, ...(onRestore ? { restored: true } : {}) });
      setFocus({ id });
    };
    if (!shown || !onRestore) return back();
    onRestore(shown.card).then(back, (error: unknown) =>
      setFailure(errorText?.(error) ?? labels.acceptFailed),
    );
  }

  return {
    working,
    failure,
    answer,
    cards,
    focus,
    patch,
    start,
    acceptOne,
    acceptAll,
    dismiss,
    restore,
  };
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
      <div className="ko-propose__actions">
        <Button
          size="sm"
          variant="quiet"
          disabled={shown.saving === true}
          onClick={() => patch(card.id, { edit: undefined })}
        >
          {labels.cancelEdit}
        </Button>
      </div>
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
  const { cards, patch, acceptOne, acceptAll, dismiss, restore, working, focus } = proposal;
  const pending = cards.filter((shown) => shown.state === "pending");
  const accepted = cards.filter((shown) => shown.state === "accepted");
  const dismissed = cards.filter((shown) => shown.state === "dismissed");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  // After an accept or a dismiss, focus would be lost with the button: it goes to the next card, or to the heading.
  useEffect(() => {
    if (!focus) return;
    const target = focus.id === "heading" ? headingRef.current : cardRefs.current.get(focus.id);
    (target ?? headingRef.current)?.focus();
  }, [focus]);
  return (
    <>
      <h3 ref={headingRef} tabIndex={-1} className="ko-propose__heading">
        {labels.proposals}
      </h3>
      {cards.length === 0 ? <p className="ko-propose__empty">{labels.nothing}</p> : null}
      {pending.length > 1 ? (
        <div className="ko-propose__all">
          <Button
            size="sm"
            variant="primary"
            disabled={working !== null}
            onClick={() => void acceptAll()}
          >
            {labels.acceptAll(pending.length)}
          </Button>
        </div>
      ) : null}
      <ul className="ko-propose__cards">
        {pending.map((shown) => (
          <li key={shown.card.id}>
            <ProposalCardView
              ref={(element) => {
                if (element) cardRefs.current.set(shown.card.id, element);
                else cardRefs.current.delete(shown.card.id);
              }}
              context={context}
              kind={labels.kind}
              reason={shown.card.why}
              note={shown.failure ?? labels.note}
              labels={labels}
              busy={shown.saving === true}
              acceptDisabled={working !== null}
              onDismiss={() => dismiss(shown.card.id)}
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
                <Button size="sm" variant="quiet" onClick={() => restore(shown.card.id)}>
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
            {uniqueKeys(answer.questions).map(({ key, text }) => (
              <li key={key}>{text}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {answer.leftOut.length > 0 ? (
        <section className="ko-propose__section">
          <h3>{labels.leftOut}</h3>
          <ul>
            {uniqueKeysOf(answer.leftOut).map(({ key, entry }) => (
              <li key={key}>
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
  errorText,
  onDismiss,
  onRestore,
  singlePass = false,
  sources = [],
  context,
  container,
}: ProposalDialogProps) {
  const [request, setRequest] = useState("");
  const [depth, setDepth] = useState<"essential" | "complete">("essential");
  const [picked, setPicked] = useState<readonly string[]>([]);
  const requestId = useId();
  const requestRef = useRef<HTMLTextAreaElement>(null);
  const proposal = useProposal({ run, accept, errorText, onDismiss, onRestore }, labels, () =>
    sources.filter((source) => picked.includes(source.id)).map((source) => source.text),
  );
  const { working, failure, answer, cards } = proposal;
  const busy = working !== null;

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
          void proposal.start({ request, depth }, false);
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
        {singlePass ? null : (
          <Segmented
            label={labels.depth}
            value={depth}
            onValueChange={(value) => setDepth(value === "complete" ? "complete" : "essential")}
            options={[
              { value: "essential", label: labels.essential },
              { value: "complete", label: labels.complete },
            ]}
          />
        )}
        <Sources sources={sources} picked={picked} onPick={setPicked} legend={labels.sources} />
        <div className="ko-propose__actions">
          <Button type="submit" variant="koklo" icon="auto_awesome" disabled={busy}>
            {working === "run" ? labels.running : labels.run}
          </Button>
        </div>
      </form>
      <div className="ko-propose__result">
        {/* An alert is announced by its role: it stays out of the polite region, or it would be read twice. */}
        {failure ? (
          <p className="ko-propose__alert" role="alert">
            {failure}
          </p>
        ) : null}
        {answer?.status === "refused" ? (
          <p className="ko-propose__alert" role="alert">
            {answer.message}
          </p>
        ) : null}
        <div className="ko-propose__live" aria-live="polite">
          {answer?.status === "proposal" ? (
            <>
              {uniqueKeys(answer.notices).map(({ key, text }) => (
                <p key={key} className="ko-propose__notice">
                  {text}
                </p>
              ))}
              <Cards proposal={proposal} labels={labels} context={context ?? labels.title} />
              <Aside answer={answer} labels={labels} />
              {cards.length > 0 && !singlePass ? (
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
      </div>
    </Modal>
  );
}
