import { useModuleHost, useShell } from "@koklo/shell";
import { Button, Icon, Modal, Skeleton } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useEffect, useId, useState } from "react";
import { estimateOf, INSTRUCTION_MAX } from "../../domain/run.ts";
import type { ProposeRequest, RunOut } from "./api.ts";
import { useIdea } from "./empty.tsx";
import type { Messages } from "./labels.ts";
import { BOX, H1, INPUT, MUTED, PAGE, ROW, STRONG, TITLE_ROW } from "./styles.ts";

/** Koklo's panel tells an open window that a run started or changed, so it reads again. */
export const PROPOSAL_EVENT = "koklo:functional-proposal";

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
const NOTICE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  padding: "15.9px 20px 16.25px",
  borderRadius: 18,
};
const KOKLO_NOTICE: CSSProperties = { ...NOTICE, gap: 16, background: "var(--ko-koklo-bg)" };
/** Amber ground and icon, the text in the usual colours (board FinCadrageEssentiel). */
const AMBER_NOTICE: CSSProperties = {
  ...NOTICE,
  paddingInlineStart: 18,
  background: "var(--ko-amber-bg)",
};
const LINES: CSSProperties = {
  display: "grid",
  gap: 2,
  flex: 1,
  minInlineSize: 0,
  lineHeight: 1.2,
};

function Notice({
  style,
  icon,
  title,
  text,
  textColor,
  children,
}: {
  style: CSSProperties;
  icon: ReactNode;
  title: string;
  text?: string | undefined;
  textColor?: string;
  children?: ReactNode;
}) {
  return (
    <div style={style}>
      {icon}
      <div style={LINES}>
        <strong style={STRONG}>{title}</strong>
        {text ? <span style={{ fontSize: 14, color: textColor }}>{text}</span> : null}
      </div>
      {children}
    </div>
  );
}

/**
 * `N propositions de Koklo à relire` (board FinCadrageEssentiel), with `Ouvrir la Relecture` where the Review app is on
 * the desktop (KO-504): the proposals are reviewed there.
 */
export function ReviewBanner({
  count,
  onOpenReview,
  m,
}: {
  count: number;
  /** Opens the Review on the Functional page; absent where the person has no Review app. */
  onOpenReview?: (() => void) | undefined;
  m: Messages;
}) {
  return (
    <Notice
      style={AMBER_NOTICE}
      icon={
        <span style={{ display: "flex", color: "var(--ko-amber-text)" }}>
          <Icon name="rate_review" size={22} />
        </span>
      }
      title={m["functional.review.banner"]({ count })}
      text={m["functional.review.bannerText"]()}
      textColor="var(--ko-muted)"
    >
      {onOpenReview ? (
        <Button
          variant="primary"
          trailingIcon="arrow_forward"
          // The banner keeps the height of its two lines (board FinCadrageEssentiel): the button overlaps its padding.
          style={{ marginBlock: -8, marginInlineEnd: -6 }}
          onClick={onOpenReview}
        >
          {m["functional.review.open"]()}
        </Button>
      ) : null}
    </Notice>
  );
}

type Choice = "essential" | "questions" | "complete";

function ChoiceCard({
  name,
  value,
  checked,
  onSelect,
  title,
  tag,
  size,
  text,
}: {
  name: string;
  value: Choice;
  checked: boolean;
  onSelect(value: Choice): void;
  title: string;
  tag?: string;
  size?: string | undefined;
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
          <strong id={`${id}-title`} style={STRONG}>
            {title}
          </strong>
          {tag ? (
            <strong style={{ ...STRONG, fontSize: 13, color: "var(--ko-koklo-text)" }}>
              {tag}
            </strong>
          ) : null}
          {size ? <span style={{ ...MUTED, fontSize: 13 }}>{size}</span> : null}
        </span>
        <span id={`${id}-text`} style={{ ...MUTED, fontSize: 14, lineHeight: 1.45 }}>
          {text}
        </span>
      </span>
    </label>
  );
}

/** The propose dialog of the Functional spec (board FinCadrageProposer): how much, a line of guidance, the launch. */
export function ProposeDialog({
  open,
  onOpenChange,
  propose,
  onStarted,
  m,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  propose(request: ProposeRequest): Promise<unknown>;
  onStarted(): void;
  m: Messages;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={m["functional.propose.title"]()}
      subtitle={m["functional.propose.subtitle"]()}
      glyph="auto_awesome"
      tile={
        <span aria-hidden="true" style={TILE}>
          <Icon name="auto_awesome" size={22} />
        </span>
      }
      closeLabel={m["functional.propose.close"]()}
      // Where the board pins the window: its choices do not move when a message shows under them.
      lift={332}
    >
      {/* Mounted with the window: the idea is read and the form starts afresh each time it opens. */}
      <ProposeForm
        onCancel={() => onOpenChange(false)}
        propose={propose}
        onStarted={() => {
          onOpenChange(false);
          onStarted();
        }}
        m={m}
      />
    </Modal>
  );
}

function ProposeForm({
  onCancel,
  propose,
  onStarted,
  m,
}: {
  onCancel(): void;
  propose(request: ProposeRequest): Promise<unknown>;
  onStarted(): void;
  m: Messages;
}) {
  const host = useModuleHost();
  const { openApp } = useShell();
  const idea = useIdea();
  const [mode, setMode] = useState<Choice>("essential");
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ key: string; text: string }>();
  const name = useId();
  const instructionId = useId();
  const estimate = idea ? estimateOf(idea.pages) : undefined;
  const unpublished = idea?.version === null;

  const run = async () => {
    setBusy(true);
    setFailure(undefined);
    try {
      await propose({ mode, instruction: instruction.trim() });
      onStarted();
    } catch (error) {
      setBusy(false);
      const key = host.errorOf(error)?.key ?? "";
      setFailure({
        key,
        text: host.proposalErrorText(error) ?? m["functional.propose.failed"](),
      });
    }
  };

  return (
    <form
      style={{ display: "grid", gap: 10, marginBlockStart: 16 }}
      onSubmit={(event) => {
        event.preventDefault();
        void run();
      }}
    >
      <fieldset style={{ display: "grid", gap: 8, border: 0, margin: 0, padding: 0 }}>
        <legend className="ko-visually-hidden">{m["functional.propose.choices"]()}</legend>
        <ChoiceCard
          name={name}
          value="essential"
          checked={mode === "essential"}
          onSelect={setMode}
          title={m["functional.propose.essential"]()}
          tag={m["functional.propose.recommended"]()}
          size={estimate && m["functional.propose.essentialSize"](estimate)}
          text={m["functional.propose.essentialText"]()}
        />
        <ChoiceCard
          name={name}
          value="questions"
          checked={mode === "questions"}
          onSelect={setMode}
          title={m["functional.propose.questions"]()}
          text={m["functional.propose.questionsText"]()}
        />
        <ChoiceCard
          name={name}
          value="complete"
          checked={mode === "complete"}
          onSelect={setMode}
          title={m["functional.propose.complete"]()}
          size={estimate && m["functional.propose.completeSize"]({ features: estimate.complete })}
          text={m["functional.propose.completeText"]()}
        />
      </fieldset>
      <label htmlFor={instructionId} style={{ fontSize: 14, marginBlockStart: 5 }}>
        <strong style={STRONG}>{m["functional.propose.instruction"]()}</strong>{" "}
        <span style={MUTED}>{m["functional.propose.optional"]()}</span>
      </label>
      <textarea
        id={instructionId}
        value={instruction}
        rows={2}
        maxLength={INSTRUCTION_MAX}
        placeholder={m["functional.propose.example"]()}
        onChange={(event) => setInstruction(event.target.value)}
        style={{
          ...INPUT,
          marginBlock: "-2.5px 0.5px",
          minBlockSize: 66,
          paddingBlock: "9px 7px",
          paddingInline: 14,
          resize: "none",
        }}
      />
      {unpublished ? (
        <div role="status" style={{ ...ROW, ...KOKLO_NOTICE, fontSize: 14 }}>
          <span style={{ flex: 1, minInlineSize: 200 }}>{m["functional.propose.noIdea"]()}</span>
          <Button size="sm" onClick={() => openApp("idea")}>
            {m["functional.propose.openIdea"]()}
          </Button>
        </div>
      ) : idea ? (
        <p style={{ ...MUTED, ...ROW, gap: 8, fontSize: 14, marginBlockStart: 4 }}>
          <Icon name="menu_book" size={18} />
          {m["functional.propose.reads"]({ version: idea.version as number })}
        </p>
      ) : null}
      {failure ? (
        <div role="alert" style={{ ...ROW, fontSize: 14 }}>
          <span>{failure.text}</span>
          {failure.key === "kit.error.agentUnavailable" ? (
            <Button size="sm" onClick={() => openApp("settings")}>
              {m["functional.propose.addKey"]()}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBlockStart: 10 }}>
        <p style={{ ...MUTED, fontSize: 13, flex: 1 }}>{m["functional.propose.note"]()}</p>
        <Button variant="quiet" style={{ fontWeight: 500 }} onClick={onCancel}>
          {m["functional.propose.cancel"]()}
        </Button>
        <Button
          type="submit"
          variant="koklo"
          icon="auto_awesome"
          disabled={busy || unpublished || idea === undefined}
        >
          {m["functional.propose.run"]()}
        </Button>
      </div>
    </form>
  );
}

const Spinner = () => <span aria-hidden="true" className="ko-spinner" />;

const WRITING = {
  essential: ["functional.run.writingEssential", "functional.run.subtitleEssential"],
  questions: ["functional.run.writingEssential", "functional.run.subtitleEssential"],
  complete: ["functional.run.writingComplete", "functional.run.subtitleComplete"],
  further: ["functional.run.writingFurther", "functional.run.subtitleFurther"],
} as const;

const ROW_STYLE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  padding: "14.25px 20px",
  minBlockSize: 40,
};

function GroupRow({ group, m }: { group: RunOut["groups"][number]; m: Messages }) {
  const waiting = group.state === "waiting";
  return (
    <li style={{ ...ROW_STYLE, borderBlockEnd: "1px solid var(--ko-border)" }}>
      {group.state === "written" ? (
        <Icon name="check_circle" size={18} style={{ color: "var(--ko-green-text)" }} />
      ) : group.state === "writing" ? (
        <Spinner />
      ) : (
        <Icon name="radio_button_unchecked" size={18} style={{ color: "var(--ko-muted)" }} />
      )}
      <span style={{ ...LINES, lineHeight: 1.25 }}>
        {waiting ? (
          <>
            <span className="ko-visually-hidden">
              {`${group.title} · ${m["functional.run.groupWaiting"]()}`}
            </span>
            <Skeleton width="30%" />
            <Skeleton width="52%" />
          </>
        ) : (
          <>
            <strong style={STRONG}>{group.title}</strong>
            {group.state === "written" ? (
              <span style={{ ...MUTED, fontSize: 14 }}>{group.description}</span>
            ) : (
              <>
                <span className="ko-visually-hidden">{m["functional.run.groupWriting"]()}</span>
                <Skeleton width="62%" />
              </>
            )}
          </>
        )}
      </span>
      {group.state === "written" ? (
        <span style={{ ...MUTED, fontSize: 14 }}>
          {m["functional.groups.features"]({ count: group.featureCount })}
        </span>
      ) : null}
    </li>
  );
}

/** Koklo writing, group by group (board FinCadrageEcriture). */
export function WritingView({ run, onStop, m }: { run: RunOut; onStop(): void; m: Messages }) {
  const [line, subtitle] = WRITING[run.mode as keyof typeof WRITING] ?? WRITING.essential;
  const title =
    run.groups.length > 0
      ? m[line]({ written: run.written, total: run.groups.length })
      : run.mode === "questions" && run.questions.length === 0
        ? m["functional.run.asking"]()
        : m["functional.run.listing"]();
  return (
    <div style={{ ...PAGE, gap: 17 }}>
      <div style={{ ...ROW, ...TITLE_ROW }}>
        <div style={{ ...ROW, alignItems: "baseline", position: "relative", insetBlockStart: 1 }}>
          <h1 style={H1}>{m["functional.groups.title"]()}</h1>
          <span style={{ ...MUTED, fontSize: 15 }}>{m[subtitle]()}</span>
        </div>
      </div>
      <Notice
        style={KOKLO_NOTICE}
        icon={<Spinner />}
        title={title}
        text={m["functional.run.leave"]()}
        textColor="var(--ko-muted)"
      >
        <Button variant="quiet" onClick={onStop} style={{ marginBlock: -2 }}>
          {m["functional.run.stop"]()}
        </Button>
      </Notice>
      {/* The progress is said once per group, not on every read. */}
      <p role="status" className="ko-visually-hidden">
        {title}
      </p>
      {run.groups.length > 0 ? (
        <ul style={{ ...BOX, listStyle: "none", margin: "1.5px 0 0", padding: 0 }}>
          {run.groups.map((group) => (
            <GroupRow key={group.title} group={group} m={m} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const ERRORS = {
  "functional.run.errorProvider": "functional.run.errorProvider",
  "functional.run.errorCap": "functional.run.errorCap",
  "functional.run.errorNoKey": "functional.run.errorNoKey",
  "functional.run.errorBusy": "functional.run.errorBusy",
  "functional.run.errorConfiguration": "functional.run.errorConfiguration",
  "functional.run.errorNoAccess": "functional.run.errorNoAccess",
  "functional.run.errorStalled": "functional.run.errorStalled",
} as const;

/** What a run that is not writing still asks of the person: its questions, or a retry after it failed. */
export function RunNotice({
  run,
  canWrite,
  onAnswer,
  onRetry,
  onGiveUp,
  m,
}: {
  run: RunOut | null;
  canWrite: boolean;
  onAnswer(conversationId: string): void;
  onRetry(runId: string): void;
  onGiveUp(runId: string): void;
  m: Messages;
}) {
  if (!run || !canWrite) return null;
  if (run.status === "asking") {
    const conversation = run.conversationId;
    return (
      <Notice
        style={KOKLO_NOTICE}
        icon={<Icon name="auto_awesome" size={20} />}
        title={m["functional.run.waitingAnswers"]()}
      >
        {conversation ? (
          <Button variant="koklo" onClick={() => onAnswer(conversation)}>
            {m["functional.run.answer"]()}
          </Button>
        ) : null}
        <Button variant="quiet" onClick={() => onGiveUp(run.id)}>
          {m["functional.run.stop"]()}
        </Button>
      </Notice>
    );
  }
  if (run.status !== "failed") return null;
  const error = ERRORS[run.errorKey as keyof typeof ERRORS] ?? "functional.run.errorProvider";
  return (
    <div role="alert">
      <Notice
        style={AMBER_NOTICE}
        icon={<Icon name="error" size={20} />}
        title={m["functional.run.failed"]()}
        text={`${m[error]()} ${run.written > 0 ? m["functional.run.failedKept"]() : ""}`.trim()}
      >
        <Button onClick={() => onRetry(run.id)}>{m["functional.run.retry"]()}</Button>
        <Button variant="quiet" onClick={() => onGiveUp(run.id)}>
          {m["functional.run.giveUp"]()}
        </Button>
      </Notice>
    </div>
  );
}

/** Reads again every second and a half while Koklo writes, and when its panel says a run changed. */
export function useRunUpdates(run: RunOut | null | undefined, reload: () => void) {
  const running = run?.status === "queued" || run?.status === "writing";
  useEffect(() => {
    window.addEventListener(PROPOSAL_EVENT, reload);
    return () => window.removeEventListener(PROPOSAL_EVENT, reload);
  }, [reload]);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(reload, 1500);
    return () => window.clearInterval(timer);
  }, [running, reload]);
  return running;
}

/**
 * Shows Koklo's message in its panel when a run the person was watching ends or asks its questions; nothing for one
 * that was already over when the window opened.
 */
export function useKokloReply(run: RunOut | null | undefined, show: (id: string) => void) {
  const [watched, setWatched] = useState<string>();
  const status = run?.status;
  const id = run?.id;
  const conversation = run?.conversationId;
  useEffect(() => {
    if (!id) return;
    if (status === "queued" || status === "writing") setWatched(id);
    else if (watched === id && conversation && (status === "done" || status === "asking")) {
      setWatched(undefined);
      show(conversation);
    }
  }, [id, status, conversation, watched, show]);
}
