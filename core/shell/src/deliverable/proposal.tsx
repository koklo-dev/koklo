import { Button, Icon, Modal } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useId, useRef, useState } from "react";
import type { ModuleHost } from "../module-host.tsx";
import type { Call, Words } from "./pages.tsx";
import type { DeliverableProposeView } from "./view.ts";

/**
 * Koklo's proposal of a deliverable in its window (KO-1305): the choice dialog (how much, a line of guidance), the one
 * button at the top of the sidebar (`Proposer avec Koklo`, then `Koklo propose… n / N`, then `Relire N propositions`)
 * and what Koklo says when it is done or could not do it. The window calls the engine's `<module>.propose` and reads
 * `<module>.proposal` while Koklo writes.
 */

export type ProposalDepth = "essential" | "complete";

/** The latest run, as `<module>.proposal` gives it. */
export interface ProposalRun {
  readonly id: string;
  readonly depth: ProposalDepth;
  readonly state: "writing" | "done" | "failed";
  readonly total: number | null;
  readonly written: number;
  readonly leftOut: readonly { readonly title: string; readonly reason: string }[];
  readonly error: string | null;
  readonly errorKey: string | null;
}

/** What Koklo says next to the window once a run ended here. */
export type ProposalNotice =
  | { readonly kind: "done"; readonly run: ProposalRun }
  | { readonly kind: "failed"; readonly key: string; readonly text: string };

/** The line of guidance, as the operation takes it. */
export const INSTRUCTION_MAX = 300;
/** How often the window reads the run while Koklo writes. */
const POLL_MS = 1500;

export interface DeliverableProposal {
  /** Koklo writes now (this window asked, or another one did). */
  readonly writing: boolean;
  /** The run while Koklo writes: `n / N` once it answered. */
  readonly run: ProposalRun | null;
  readonly notice: ProposalNotice | null;
  start(depth: ProposalDepth, instruction: string): Promise<void>;
  dismiss(): void;
}

/**
 * Reads the latest run (a proposal another window started shows here too), starts one, follows it while Koklo writes,
 * and reads the deliverable again when it is done. Nothing is read where the deliverable has no proposal.
 */
export function useDeliverableProposal(
  host: ModuleHost,
  call: Call,
  enabled: boolean,
  onDone: () => void,
): DeliverableProposal {
  const [run, setRun] = useState<ProposalRun | null>(null);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<ProposalNotice | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  const read = useCallback(async () => {
    const out = await call<{ run: ProposalRun | null }>("proposal").catch(() => null);
    if (alive.current && out) setRun(out.run);
    return out?.run ?? null;
  }, [call]);
  useEffect(() => {
    if (enabled) void read();
  }, [enabled, read]);
  const writing = asking || run?.state === "writing";
  // While Koklo writes, the run is read again: the count shows once Koklo answered, and the end when another window
  // asked.
  useEffect(() => {
    if (!enabled || !writing) return;
    const timer = setInterval(async () => {
      const latest = await read();
      if (!asking && latest && latest.state !== "writing") done.current();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [enabled, writing, asking, read]);

  const start = async (depth: ProposalDepth, instruction: string) => {
    setNotice(null);
    setAsking(true);
    setRun(null);
    try {
      const out = await call<{ run: ProposalRun }>("propose", {
        depth,
        ...(instruction.trim() ? { instruction: instruction.trim() } : {}),
      });
      if (!alive.current) return;
      setRun(out.run);
      setNotice({ kind: "done", run: out.run });
    } catch (error) {
      if (!alive.current) return;
      setNotice({
        kind: "failed",
        key: host.errorOf(error)?.key ?? "",
        text: host.proposalErrorText(error) ?? "",
      });
      await read();
    } finally {
      if (alive.current) setAsking(false);
      done.current();
    }
  };
  return { writing, run, notice, start, dismiss: () => setNotice(null) };
}

/** `Koklo propose…`, then `Koklo propose… 3 / 6` once Koklo answered. */
export function proposingText(words: Words, run: ProposalRun | null): string {
  const { m } = words;
  return run?.state === "writing" && run.total !== null
    ? m["shell.deliverable.proposingCount"]({ written: run.written, total: run.total })
    : m["shell.deliverable.proposing"]();
}

const SIDE: CSSProperties = { display: "grid", padding: "0 0 10px" };

/**
 * The one Koklo button at the top of the window's sidebar: what Koklo does now, the proposals to review, or the way to
 * ask for them. Nothing for a person who may neither review nor write.
 */
export function ProposalSideButton({
  words,
  writing,
  run,
  toReview,
  onReview,
  onPropose,
}: {
  words: Words;
  writing: boolean;
  run: ProposalRun | null;
  toReview: number;
  onReview: (() => void) | undefined;
  onPropose: (() => void) | undefined;
}) {
  const { m } = words;
  if (writing) {
    // Not a disabled button: its words stay readable (no pale text), and a screen reader hears the count move.
    return (
      <div style={SIDE}>
        <div role="status" className="ko-button ko-button--koklo ko-button--md">
          <Icon name="auto_awesome" size={18} />
          {proposingText(words, run)}
        </div>
      </div>
    );
  }
  if (toReview > 0 && onReview) {
    return (
      <div style={SIDE}>
        <Button variant="koklo" icon="rate_review" onClick={onReview}>
          {m["shell.deliverable.review"]({ count: toReview })}
        </Button>
      </div>
    );
  }
  if (!onPropose) return null;
  return (
    <div style={SIDE}>
      <Button variant="koklo" icon="auto_awesome" onClick={onPropose}>
        {m["shell.deliverable.propose"]()}
      </Button>
    </div>
  );
}

const NOTICE: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  flexWrap: "wrap",
  gap: 12,
  padding: "14px 18px",
  borderRadius: 18,
  marginBlockEnd: 16,
};
const LINES: CSSProperties = { display: "grid", gap: 4, flex: "1 1 260px", minInlineSize: 0 };
const ACTIONS: CSSProperties = { display: "flex", gap: 8, flexWrap: "wrap" };

/** Keys whose fix is in the Settings: no AI key, or a key the provider refuses. */
const SETTINGS_KEYS = new Set(["kit.error.agentUnavailable", "kit.error.agentRefused"]);

/**
 * What Koklo says once a run ended: the proposals written and what it left out, or why it could not, in its own words,
 * with the deliverable left as it was and the way to add an AI key.
 */
export function ProposalNoticeView({
  words,
  notice,
  onDismiss,
  onRetry,
  onSettings,
}: {
  words: Words;
  notice: ProposalNotice;
  onDismiss(): void;
  onRetry(): void;
  onSettings(): void;
}) {
  const { m, app } = words;
  if (notice.kind === "failed") {
    return (
      <div role="alert" style={{ ...NOTICE, background: "var(--ko-amber-bg)" }}>
        <span style={{ display: "flex", color: "var(--ko-amber-text)" }}>
          <Icon name="error" size={22} />
        </span>
        <span style={LINES}>
          <strong>{notice.text || m["shell.deliverable.proposeFailed"]()}</strong>
          <span style={{ color: "var(--ko-muted)" }}>
            {m["shell.deliverable.proposeKept"]({ app })}
          </span>
        </span>
        <span style={ACTIONS}>
          {SETTINGS_KEYS.has(notice.key) ? (
            <Button size="sm" onClick={onSettings}>
              {m["shell.deliverable.proposeAddKey"]()}
            </Button>
          ) : (
            <Button size="sm" onClick={onRetry}>
              {m["shell.deliverable.proposeRetry"]()}
            </Button>
          )}
          <Button size="sm" variant="quiet" onClick={onDismiss}>
            {m["shell.deliverable.proposeDismiss"]()}
          </Button>
        </span>
      </div>
    );
  }
  const { run } = notice;
  return (
    <div role="status" style={{ ...NOTICE, background: "var(--ko-koklo-bg)" }}>
      <span style={{ display: "flex", color: "var(--ko-koklo-text)" }}>
        <Icon name="auto_awesome" size={22} />
      </span>
      <span style={LINES}>
        <strong>{m["shell.deliverable.proposeDone"]({ count: run.written })}</strong>
        {run.leftOut.length > 0 ? (
          <span style={{ color: "var(--ko-muted)" }}>
            {m["shell.deliverable.proposeLeftOut"]({
              list: run.leftOut.map((entry) => entry.title).join(", "),
            })}
          </span>
        ) : null}
        {run.leftOut.length > 0 ? (
          <ul style={{ margin: 0, paddingInlineStart: 18, color: "var(--ko-muted)", fontSize: 14 }}>
            {run.leftOut.map((entry) => (
              <li key={entry.title}>
                {entry.reason ? `${entry.title} · ${entry.reason}` : entry.title}
              </li>
            ))}
          </ul>
        ) : null}
      </span>
      <span style={ACTIONS}>
        <Button size="sm" variant="quiet" onClick={onDismiss}>
          {m["shell.deliverable.proposeDismiss"]()}
        </Button>
      </span>
    </div>
  );
}

type Choice = ProposalDepth | "hand";

function ChoiceCard({
  name,
  value,
  checked,
  onSelect,
  title,
  tag,
  text,
}: {
  name: string;
  value: Choice;
  checked: boolean;
  onSelect(value: Choice): void;
  title: string;
  tag?: string | undefined;
  text: string;
}) {
  const id = useId();
  return (
    <label
      style={{
        display: "flex",
        gap: 12,
        padding: "14px 18px 14.5px",
        borderRadius: 16,
        border: `1px solid var(${checked ? "--ko-text" : "--ko-border"})`,
        background: checked ? "var(--ko-chip)" : "transparent",
        cursor: "pointer",
      }}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={() => onSelect(value)}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
        style={{
          inlineSize: 18,
          blockSize: 18,
          flex: "none",
          margin: "1px 0 0",
          accentColor: "var(--ko-text)",
        }}
      />
      <span style={{ display: "grid", gap: 2 }}>
        <span style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
          <strong id={`${id}-title`}>{title}</strong>
          {tag ? (
            <strong style={{ fontSize: 13, color: "var(--ko-koklo-text)" }}>{tag}</strong>
          ) : null}
        </span>
        <span
          id={`${id}-text`}
          style={{ color: "var(--ko-muted)", fontSize: 14, lineHeight: 1.45 }}
        >
          {text}
        </span>
      </span>
    </label>
  );
}

const TILE: CSSProperties = {
  inlineSize: 44,
  blockSize: 44,
  borderRadius: 14,
  display: "grid",
  placeItems: "center",
  background: "var(--ko-koklo)",
  color: "#fff",
  flex: "none",
};

/**
 * The choice dialog (boards FinCadrageProposer's pattern), centred over the app: "L'essentiel" (recommended, first),
 * "Complet", or writing by hand; an optional line of guidance; "Lancer". Koklo's work then shows on the sidebar's button.
 */
export function ProposeDialog({
  open,
  onOpenChange,
  words,
  propose,
  onStart,
  onByHand,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  words: Words;
  propose: DeliverableProposeView | undefined;
  onStart(depth: ProposalDepth, instruction: string): void;
  /** Writing by hand, where a section lets a person add an item. */
  onByHand: (() => void) | undefined;
}) {
  const { m, t, app } = words;
  const [choice, setChoice] = useState<Choice>("essential");
  const [instruction, setInstruction] = useState("");
  const name = useId();
  const instructionId = useId();
  const own = (key: string | undefined, fallback: string) => (key ? t(key) : fallback);
  useEffect(() => {
    if (open) {
      setChoice("essential");
      setInstruction("");
    }
  }, [open]);
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={m["shell.deliverable.proposeTitle"]({ app })}
      subtitle={own(propose?.reads, m["shell.deliverable.proposeReads"]())}
      glyph="auto_awesome"
      tile={
        <span aria-hidden="true" style={TILE}>
          <Icon name="auto_awesome" size={22} />
        </span>
      }
      closeLabel={m["shell.deliverable.proposeClose"]()}
    >
      <form
        style={{ display: "grid", gap: 16 }}
        onSubmit={(event) => {
          event.preventDefault();
          if (choice === "hand") onByHand?.();
          else onStart(choice, instruction);
        }}
      >
        <fieldset style={{ display: "grid", gap: 10, border: 0, margin: 0, padding: 0 }}>
          <legend style={{ fontWeight: 600, marginBlockEnd: 10 }}>
            {m["shell.deliverable.proposeChoices"]()}
          </legend>
          <ChoiceCard
            name={name}
            value="essential"
            checked={choice === "essential"}
            onSelect={setChoice}
            title={m["shell.deliverable.proposeEssential"]()}
            tag={m["shell.deliverable.proposeRecommended"]()}
            text={own(propose?.essential, m["shell.deliverable.proposeEssentialText"]())}
          />
          <ChoiceCard
            name={name}
            value="complete"
            checked={choice === "complete"}
            onSelect={setChoice}
            title={m["shell.deliverable.proposeComplete"]()}
            text={own(propose?.complete, m["shell.deliverable.proposeCompleteText"]())}
          />
          {onByHand ? (
            <ChoiceCard
              name={name}
              value="hand"
              checked={choice === "hand"}
              onSelect={setChoice}
              title={m["shell.deliverable.writeByHand"]()}
              text={m["shell.deliverable.proposeByHandText"]()}
            />
          ) : null}
        </fieldset>
        {choice === "hand" ? null : (
          <div style={{ display: "grid", gap: 6 }}>
            <label htmlFor={instructionId} style={{ fontWeight: 600 }}>
              {m["shell.deliverable.proposeInstruction"]()}{" "}
              <span style={{ fontWeight: 400, color: "var(--ko-muted)" }}>
                {m["shell.deliverable.proposeOptional"]()}
              </span>
            </label>
            <textarea
              id={instructionId}
              className="ko-propose__input"
              rows={2}
              value={instruction}
              maxLength={INSTRUCTION_MAX}
              placeholder={own(propose?.example, m["shell.deliverable.proposeExample"]())}
              onChange={(event) => setInstruction(event.target.value)}
            />
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            {m["shell.deliverable.proposeCancel"]()}
          </Button>
          {choice === "hand" ? (
            <Button type="submit" icon="edit">
              {m["shell.deliverable.writeByHand"]()}
            </Button>
          ) : (
            <Button type="submit" variant="koklo" icon="auto_awesome">
              {m["shell.deliverable.proposeRun"]()}
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
