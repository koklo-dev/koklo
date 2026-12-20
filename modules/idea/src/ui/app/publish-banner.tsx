import { Button, Icon, useFormat } from "@koklo/ui";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import type { Messages } from "./labels.ts";

const BASE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 12,
  marginBlockStart: -8,
  padding: "12px 14px 12px 16px",
  borderRadius: 16,
  fontSize: "var(--ko-text-small)",
  lineHeight: 1.45,
};
const INFO: CSSProperties = { ...BASE, background: "var(--ko-chip)" };
const DONE: CSSProperties = { ...BASE, background: "var(--ko-green-bg)" };
const MUTED: CSSProperties = { color: "var(--ko-muted)" };

export interface Published {
  readonly version: number;
  readonly publishedAt: string;
}

/** What the banner needs from the window: the state it reads and the two things it can ask for. */
export interface PublishBannerProps {
  readonly m: Messages;
  readonly canWrite: boolean;
  /** Whether the person may publish (`idea.publish`): the button is left out for the others. */
  readonly canPublish: boolean;
  /** The message key of a failure of `idea.publish`, when the host knows it. */
  readonly keyOf: (error: unknown) => string | undefined;
  readonly published: Published | null;
  /** Whether the need page has text, as typed (it may not be saved yet). */
  readonly needFilled: boolean;
  /** Saves what is being typed; false when it could not be saved. */
  saveFirst(): Promise<boolean>;
  /** Runs `idea.publish`; rejects when it did not go through. */
  publish(): Promise<void>;
  /** The idea was published (or already was): the window reads it again. */
  onDone(): void;
}

type Phase = "idle" | "sending" | "failed";

const ALREADY = "idea.error.alreadyPublished";

/**
 * The banner on top of every page: what the team can do with the idea before it is published (the "Publish the idea"
 * button, disabled with its reason while the need is empty), and what happened once it is (board FinIdeePubliee).
 */
export function PublishBanner(props: PublishBannerProps) {
  const { m, canWrite, canPublish, published, needFilled } = props;
  const format = useFormat();
  const [phase, setPhase] = useState<Phase>("idle");
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const reasonId = useId();
  const done = useRef<HTMLDivElement>(null);
  // Publishing replaces the button the person pressed: the focus goes to the banner that says it happened.
  const wasSending = useRef(false);
  useEffect(() => {
    if (published && wasSending.current) done.current?.focus();
    wasSending.current = phase === "sending";
  }, [published, phase]);
  if (published) {
    const date = format.date(published.publishedAt, { day: "numeric", month: "short" });
    const version = String(published.version);
    return (
      <div ref={done} role="status" tabIndex={-1} style={{ ...DONE, outline: "none" }}>
        <Icon name="check_circle" size={20} style={{ color: "var(--ko-green-text)" }} />
        <span style={{ flex: 1 }}>
          {canWrite
            ? m["idea.publish.done"]({ date, version })
            : m["idea.publish.doneClient"]({ date, version })}
        </span>
      </div>
    );
  }
  if (!canWrite) return null;
  const run = async () => {
    if (!needFilled || phase === "sending") return;
    setPhase("sending");
    wasSending.current = true;
    try {
      if (!(await props.saveFirst())) throw new Error("not saved");
      await props.publish();
      props.onDone();
    } catch (error) {
      const key = props.keyOf(error);
      // Someone published at the same moment: the idea is published, as asked.
      if (key === ALREADY) {
        props.onDone();
        return;
      }
      setFailure(key);
      setPhase("failed");
    }
  };
  const disabled = !needFilled || phase === "sending";
  return (
    <div style={INFO}>
      <Icon name="info" size={20} />
      <span style={{ flex: 1 }}>{m["idea.page.banner"]()}</span>
      {canPublish && !needFilled ? (
        <span id={reasonId} style={MUTED}>
          {m["idea.publish.needFirst"]()}
        </span>
      ) : null}
      {!canPublish ? null : phase === "failed" ? (
        <span role="alert" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          {failure === "idea.error.needRequired"
            ? m["idea.error.needRequired"]()
            : m["idea.publish.failed"]()}
          <Button size="sm" onClick={() => void run()}>
            {m["idea.publish.retry"]()}
          </Button>
        </span>
      ) : (
        <Button
          variant="primary"
          size="sm"
          aria-disabled={disabled}
          aria-describedby={needFilled ? undefined : reasonId}
          aria-busy={phase === "sending"}
          onClick={() => void run()}
        >
          {phase === "sending" ? m["idea.publish.sending"]() : m["idea.publish.button"]()}
        </Button>
      )}
    </div>
  );
}
