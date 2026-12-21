import { type ConflictLabels, ConflictList, type ShellConflict } from "@koklo/shell";
import { Badge, Button, Icon } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useEffect, useId, useRef } from "react";
import { type IdeaPageState, REQUIRED_PAGE } from "../../domain/pages.ts";
import { HELP_KEYS, type Messages, STATUSES, TITLES } from "./labels.ts";
import type { SaveState } from "./page-session.ts";
import { usePage } from "./use-page.ts";

const HEAD: CSSProperties = { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 };
const TITLE: CSSProperties = {
  margin: 0,
  fontSize: 30,
  fontWeight: "var(--ko-weight-semibold)" as CSSProperties["fontWeight"],
  letterSpacing: "var(--ko-tracking-heading)",
  lineHeight: "var(--ko-leading-tight)",
};
const META: CSSProperties = {
  margin: "6px 0 0",
  display: "flex",
  alignItems: "center",
  gap: 8,
  fontSize: "var(--ko-text-small)",
  color: "var(--ko-muted)",
};
const BODY: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  gap: 16,
};
const TEXT: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  minBlockSize: 240,
  padding: "12px 14px",
  border: "1px solid var(--ko-border)",
  borderRadius: 14,
  background: "transparent",
  color: "inherit",
  font: "inherit",
  fontSize: 17,
  lineHeight: 1.6,
  resize: "vertical",
};
const DISMISSED_NOTE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  padding: "12px 16px",
  border: "1px dashed var(--ko-border-strong)",
  borderRadius: 16,
  fontSize: "var(--ko-text-small)",
  color: "var(--ko-muted)",
};

/** Text for screen readers only: the page's help, read with the field. */
const HIDDEN: CSSProperties = {
  position: "absolute",
  inlineSize: 1,
  blockSize: 1,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
};

const SAVE_KEYS = {
  saved: "idea.save.saved",
  saving: "idea.save.saving",
  failed: "idea.save.failed",
  conflict: "idea.save.conflict",
} as const satisfies Record<string, keyof Messages>;

/** The two texts side by side, with the choice (the shell's conflict component, worded for two people on one page). */
function ConflictPanel({
  title,
  mine,
  theirs,
  m,
  onChoose,
}: {
  title: string;
  mine: string;
  theirs: string;
  m: Messages;
  onChoose(choice: "mine" | "theirs"): void;
}) {
  const conflict: ShellConflict = {
    id: title,
    key: title,
    fields: ["contentMd"],
    ours: { contentMd: mine },
    theirs: { contentMd: theirs },
    theirsSha: "",
  };
  // The panel appears while the person types: tell them, and bring the keyboard to the choice.
  const panel = useRef<HTMLElement>(null);
  useEffect(() => panel.current?.focus(), []);
  const labels: ConflictLabels = {
    ours: m["idea.conflict.mine"](),
    theirs: m["idea.conflict.theirs"](),
    keepOurs: m["idea.conflict.keepMine"](),
    keepTheirs: m["idea.conflict.keepTheirs"](),
    field: m["idea.conflict.field"](),
    fields: { contentMd: m["idea.conflict.field"]() },
  };
  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-label={m["idea.conflict.title"]()}
      style={{ display: "grid", gap: 12 }}
    >
      <div role="alert" style={{ display: "grid", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>{m["idea.conflict.title"]()}</h2>
        <p style={{ margin: 0, color: "var(--ko-muted)" }}>{m["idea.conflict.help"]()}</p>
      </div>
      <ConflictList
        conflicts={[conflict]}
        labels={labels}
        onResolve={(_, choice) => onChoose(choice === "ours" ? "mine" : "theirs")}
      />
    </section>
  );
}

/**
 * The line under the title: whether the text is saved, with a retry when saving failed. Screen readers hear the
 * settled states (saved, failed, waiting for a choice), not "Saving…" at every pause in the typing.
 */
function SaveLine({ save, m, onRetry }: { save: SaveState; m: Messages; onRetry(): void }) {
  const urgent = save === "failed" || save === "conflict";
  return (
    <p role={urgent ? "alert" : "status"} aria-live={urgent ? "assertive" : "polite"} style={META}>
      <span aria-hidden={save === "saving"}>{m[SAVE_KEYS[save]]()}</span>
      {save === "failed" ? (
        <Button size="sm" onClick={onRetry}>
          {m["idea.page.retry"]()}
        </Button>
      ) : null}
    </p>
  );
}

/**
 * One page: its title and status, the text (edited in place and saved as it is typed), and what the team can do with
 * it: set an optional page aside (board FinIdeeEcartee) and bring it back. Someone who cannot write reads it.
 */
export function PageEditor({
  page,
  canWrite,
  m,
  link,
  propose,
  chips,
}: {
  page: IdeaPageState;
  /** More chips for the header: who commented on the page, for the team. */
  chips?: ReactNode;
  canWrite: boolean;
  m: Messages;
  /** Lets the window follow the text as it is typed and save it before the idea is published. */
  link?: {
    onText(text: string): void;
    flush: { current: (() => Promise<boolean>) | null };
    /** Filled with a function that puts focus in the text: a stable place once a button of the page is gone. */
    focusText?: { current: (() => void) | null };
  };
  /** Opens the proposal dialog; the window saves the need first, since Koklo reads what is stored. */
  propose?: () => void;
}) {
  const state = usePage(page);
  const { session, dismissed } = state;
  const { onText, flush } = link ?? {};
  useEffect(() => onText?.(state.text), [onText, state.text]);
  useEffect(() => {
    if (!flush) return;
    flush.current = () => session.flush();
    return () => {
      flush.current = null;
    };
  }, [flush, session]);
  const helpId = useId();
  const text = useRef<HTMLTextAreaElement>(null);
  const focusText = link?.focusText;
  useEffect(() => {
    if (!focusText) return;
    focusText.current = () => text.current?.focus();
    return () => {
      focusText.current = null;
    };
  }, [focusText]);
  const note = useRef<HTMLDivElement>(null);
  const shown = useRef(dismissed);
  // Dismissing removes the button that was pressed and restoring removes the note: the focus goes where the person
  // continues, the restore button or the text.
  useEffect(() => {
    if (shown.current === dismissed) return;
    shown.current = dismissed;
    if (dismissed) note.current?.querySelector("button")?.focus();
    else text.current?.focus();
  }, [dismissed]);
  const title = m[TITLES[page.id]]();
  const required = page.id === REQUIRED_PAGE;
  // A page the team set aside is not shown on the client side.
  if (dismissed && !canWrite) return <p>{m["idea.page.notShared"]()}</p>;
  const empty = state.text.trim() === "";
  const status = m[dismissed ? "idea.status.dismissed" : STATUSES[empty ? "empty" : "draft"]]();
  const editable = canWrite && !dismissed;
  return (
    <>
      <div>
        <header style={HEAD}>
          <h1 style={TITLE}>{title}</h1>
          <Badge>{required ? m["idea.page.requiredChip"]({ status }) : status}</Badge>
          {chips}
        </header>
        {editable ? (
          <SaveLine save={state.save} m={m} onRetry={() => void session.flush()} />
        ) : null}
      </div>
      {state.conflict ? (
        <ConflictPanel
          title={title}
          mine={state.text}
          theirs={state.conflict.text}
          m={m}
          onChoose={(choice) => void session.resolve(choice)}
        />
      ) : null}
      <div style={BODY}>
        <span id={helpId} style={HIDDEN}>
          {m[HELP_KEYS[page.id]]()}
        </span>
        <textarea
          ref={text}
          aria-label={title}
          aria-describedby={helpId}
          placeholder={m[HELP_KEYS[page.id]]()}
          value={state.text}
          readOnly={!editable || state.conflict !== null || state.busy}
          onChange={(event) => session.edit(event.target.value)}
          style={{ ...TEXT, ...(dismissed ? { opacity: 0.55 } : {}) }}
        />
        {editable && propose && (empty || required) ? (
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            {/* Koklo proposes the other pages from the need: from the need page, once it has text. */}
            <Button
              variant="koklo"
              icon="auto_awesome"
              disabled={required && empty}
              onClick={propose}
            >
              {m["idea.page.proposeWithKoklo"]()}
            </Button>
            {required && empty ? <span style={META}>{m["idea.publish.needFirst"]()}</span> : null}
          </div>
        ) : null}
        {editable && !required ? (
          <Button size="sm" disabled={state.busy} onClick={() => void session.setAside(true)}>
            {m["idea.page.dismiss"]()}
          </Button>
        ) : null}
        {state.actionFailed ? <p role="alert">{m["idea.page.actionFailed"]()}</p> : null}
      </div>
      {dismissed ? (
        <div ref={note} style={DISMISSED_NOTE}>
          <Icon name="visibility_off" size={20} />
          <span style={{ flex: 1 }}>{m["idea.page.dismissedNote"]()}</span>
          <Button size="sm" disabled={state.busy} onClick={() => void session.setAside(false)}>
            {m["idea.page.restore"]()}
          </Button>
        </div>
      ) : null}
    </>
  );
}
