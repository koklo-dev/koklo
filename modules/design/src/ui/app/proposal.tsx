import { Button, Icon, useFormat } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useId, useState } from "react";
import { firstNameOf } from "../../domain/spec.ts";
import type { SystemRead } from "../../operations/read.ts";
import {
  DOT_DONE,
  DOT_NOW,
  DOT_TODO,
  H1,
  H2,
  HEADING,
  LEAD,
  PAGE,
  ROW,
  STEP,
  STEP_DETAIL,
  STEP_NAME,
  STEP_TEXT,
  STEPS,
} from "./styles.ts";
import type { Messages } from "./words.ts";

/** Where Koklo's proposal stands in the window: nothing going on, Koklo proposing, or a failure that says why. */
export type Proposing =
  | { readonly kind: "idle" }
  | { readonly kind: "running"; readonly another: boolean }
  | { readonly kind: "failed"; readonly key: string; readonly text: string };

/** How long a direction may be (`design.proposeSystem`'s `direction`). */
export const DIRECTION_MAX = 300;

const HEAD: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  flexWrap: "wrap",
  gap: 16,
};
const ACTIONS: CSSProperties = { ...ROW, gap: 8, marginInlineStart: "auto" };
const COLUMNS: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "flex-start",
  gap: 24,
};
const LEFT: CSSProperties = {
  flex: "1 1 420px",
  minInlineSize: 0,
  display: "flex",
  flexDirection: "column",
  gap: 20,
};
const SECTION: CSSProperties = { display: "flex", flexDirection: "column", gap: 9 };
const SWATCHES: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
  gap: "16px 12px",
  margin: 0,
  padding: 0,
  listStyle: "none",
};
const SWATCH: CSSProperties = {
  display: "block",
  blockSize: 44,
  borderRadius: 8,
  boxShadow: "inset 0 0 0 1px var(--ko-border)",
};
const SAMPLE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  columnGap: 24,
  rowGap: 6,
  minBlockSize: 69,
  boxSizing: "border-box",
  padding: "10px 18px",
  border: "1px solid var(--ko-border)",
  borderRadius: 16,
};
const CHIPS: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: 8,
  margin: 0,
  padding: 0,
  listStyle: "none",
};
const CHIP: CSSProperties = {
  display: "flex",
  alignItems: "center",
  blockSize: 35,
  boxSizing: "border-box",
  paddingInline: 12,
  borderRadius: 10,
  background: "var(--ko-sunken)",
  fontSize: 14,
};
const WHY: CSSProperties = {
  flex: "0 1 330px",
  minInlineSize: 260,
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 12,
  padding: "17px 20px 23px",
  borderRadius: 20,
  background: "var(--ko-koklo-bg)",
  fontSize: 14,
  lineHeight: 1.5,
};
const KOKLO_TEXT: CSSProperties = { color: "var(--ko-koklo-text)" };
const LINK: CSSProperties = {
  alignSelf: "flex-start",
  margin: "5px 0 0",
  padding: 0,
  border: 0,
  background: "none",
  font: "inherit",
  fontSize: 15,
  fontWeight: 600,
  color: "var(--ko-koklo-text)",
  cursor: "pointer",
};
const INPUT: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  padding: "9px 12px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 14,
  resize: "none",
};

const CHANGE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 6,
  margin: 0,
  padding: "14px 18px",
  borderRadius: 18,
  background: "var(--ko-blue-bg)",
  fontSize: 15,
  lineHeight: 1.5,
};
// Her words as she wrote them: line breaks kept, nothing read as markup (React puts them in as text).
const WORDS: CSSProperties = { margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" };

const Spinner = () => <span aria-hidden="true" className="ko-spinner" />;

/** A change the client asked for, as `design.system` gives it (KO-703). */
export interface SystemChange {
  readonly id: string;
  readonly text: string;
  readonly at: string;
  readonly author: string | null;
  readonly revision: number;
  readonly open: boolean;
}

/** Where the design system stands for the team's page (KO-703). */
type Stage = "proposed" | "accepted" | "sent" | "change" | "validated";

function stageOf(system: SystemRead, open: SystemChange | undefined): Stage {
  if (system.state === "validated") return "validated";
  if (system.state === "proposed") return "proposed";
  if (!system.sent) return "accepted";
  return open ? "change" : "sent";
}

/** Relative luminance of `#rrggbb`, to pick the sample's background (the lightest colour) and text (the darkest). */
export function luminanceOf(value: string): number {
  const channel = (index: number) => {
    const c = Number.parseInt(value.slice(index, index + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** The line under the title: `À partir de l’idée, du logo déposé par Marie et des 28 fonctionnalités. …`. */
export function proposalLine(m: Messages, system: SystemRead, client: string): string {
  const unused = m["design.proposal.unused"]();
  const basis = system.basis;
  if (!basis) return unused;
  const count = basis.features;
  const from =
    basis.logo && count > 0
      ? m["design.proposal.fromAll"]({ client, count })
      : basis.logo
        ? m["design.proposal.fromLogo"]({ client })
        : count > 0
          ? m["design.proposal.fromFeatures"]({ client, count })
          : m["design.proposal.fromIdea"]({ client });
  return `${from} ${unused}`;
}

function Step({
  state,
  number,
  name,
  detail,
}: {
  state: "done" | "now" | "todo";
  number: number;
  name: string;
  detail: string;
}) {
  const dot = state === "done" ? DOT_DONE : state === "now" ? DOT_NOW : DOT_TODO;
  return (
    <li style={STEP} aria-current={state === "now" ? "step" : undefined}>
      <span style={dot} aria-hidden="true">
        {state === "done" ? <Icon name="check" size={16} /> : number}
      </span>
      <span style={STEP_TEXT}>
        <span style={{ ...STEP_NAME, ...(state === "todo" ? { color: "var(--ko-muted)" } : {}) }}>
          {name}
        </span>
        <span style={STEP_DETAIL}>{detail}</span>
      </span>
    </li>
  );
}

function Section({
  title,
  children,
  style,
}: {
  title: string;
  children: ReactNode;
  style?: CSSProperties;
}) {
  const id = useId();
  return (
    <section style={{ ...SECTION, ...style }} aria-labelledby={id}>
      <h2 id={id} style={H2}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** `Proposer une autre direction`: an optional sentence, then Koklo proposes again. */
function Direction({
  onPropose,
  onCancel,
  m,
}: {
  onPropose(direction: string): void;
  onCancel(): void;
  m: Messages;
}) {
  const [direction, setDirection] = useState("");
  const id = useId();
  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 8, marginBlockStart: 4 }}
      onSubmit={(event) => {
        event.preventDefault();
        onPropose(direction.trim());
      }}
    >
      <label htmlFor={id} style={{ fontWeight: 600 }}>
        {m["design.proposal.direction"]()}{" "}
        <span style={{ fontWeight: 400, color: "var(--ko-muted)" }}>
          {m["design.proposal.optional"]()}
        </span>
      </label>
      <textarea
        id={id}
        rows={2}
        value={direction}
        maxLength={DIRECTION_MAX}
        placeholder={m["design.proposal.directionExample"]()}
        onChange={(event) => setDirection(event.target.value)}
        style={INPUT}
      />
      <div style={{ ...ROW, justifyContent: "flex-end" }}>
        <Button size="sm" variant="quiet" onClick={onCancel}>
          {m["design.proposal.cancel"]()}
        </Button>
        <Button size="sm" type="submit" variant="koklo" icon="auto_awesome">
          {m["design.proposal.run"]()}
        </Button>
      </div>
    </form>
  );
}

/** A failure of Koklo: why, that the previous proposal stays, and how to add a key when there is none. */
export function ProposalFailure({
  failure,
  kept,
  onAddKey,
  m,
}: {
  failure: Extract<Proposing, { kind: "failed" }>;
  kept: boolean;
  onAddKey(): void;
  m: Messages;
}) {
  return (
    <div role="alert" style={{ ...ROW, gap: 10, fontSize: 14 }}>
      <span style={{ flex: "1 1 220px" }}>
        {failure.text}
        {kept ? ` ${m["design.proposal.kept"]()}` : ""}
      </span>
      {failure.key === "kit.error.agentUnavailable" ? (
        <Button size="sm" onClick={onAddKey}>
          {m["design.proposal.addKey"]()}
        </Button>
      ) : null}
    </div>
  );
}

/** Koklo at work: what it does and that it takes a moment (the window stays usable). */
export function ProposalProgress({ another, m }: { another: boolean; m: Messages }) {
  return (
    <div role="status" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
      <Spinner />
      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <strong style={KOKLO_TEXT}>
          {another ? m["design.proposal.proposingAnother"]() : m["design.proposal.proposing"]()}
        </strong>
        <span style={{ color: "var(--ko-muted)" }}>{m["design.proposal.proposingNote"]()}</span>
      </span>
    </div>
  );
}

/** The client's request that waits for the team (KO-703): who, when, her words, and what to do with it. */
function OpenChange({
  change,
  client,
  day,
  m,
}: {
  change: SystemChange;
  client: string;
  day: string;
  m: Messages;
}) {
  return (
    <section style={CHANGE} aria-labelledby="design-change">
      <h2 id="design-change" style={{ ...H2, fontSize: 15 }}>
        {m["design.review.changeTitle"]({ client })}
      </h2>
      <p style={WORDS}>
        <strong style={{ fontWeight: 600 }}>
          {change.author
            ? m["design.review.changeBy"]({ person: change.author, date: day })
            : m["design.review.changeByNobody"]({ date: day })}
        </strong>
        {" · "}
        {m["design.review.changeQuote"]({ text: change.text })}
      </p>
      <p style={{ margin: 0, color: "var(--ko-muted)", fontSize: 14 }}>
        {m["design.review.changeNote"]({ client })}
      </p>
    </section>
  );
}

/**
 * The design system on its way to the client (boards FinDesignProposition, FinDesignPropositionAcceptee): title, where
 * it comes from, the three steps, `Couleurs`, `Typographie`, the default components and `Pourquoi Koklo le propose`.
 * Proposed: `Écarter`, `Modifier`, `Accepter` and `Proposer une autre direction`. Accepted (KO-703): `Modifier` and
 * `Envoyer à Marie`; once sent, the day it reached her in place of the button, until she asks for a change (shown above
 * the colours) and it can be sent again. Validated: the three steps checked and the day she did. `Modifier` opens Koklo
 * until the inspector (KO-705).
 */
export function ProposalPage({
  read,
  proposing,
  onPropose,
  onDismiss,
  onAccept,
  onSend,
  onAskKoklo,
  onAddKey,
  m,
}: {
  read: {
    readonly canWrite: boolean;
    readonly system: SystemRead;
    readonly client: string | null;
    readonly changes?: readonly SystemChange[];
  };
  proposing: Proposing;
  onPropose(direction: string): void;
  onDismiss(): Promise<void>;
  onAccept(): Promise<void>;
  onSend(): Promise<void>;
  onAskKoklo(): void;
  onAddKey(): void;
  m: Messages;
}) {
  const { date, time } = useFormat();
  const { system, canWrite } = read;
  const client = read.client ?? m["design.client.fallback"]();
  const [asking, setAsking] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const [dismissFailed, setDismissFailed] = useState(false);
  const [acting, setActing] = useState<"accept" | "send" | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const running = proposing.kind === "running";
  const day = (at: string) => date(at, { day: "numeric", month: "short" });
  const open = (read.changes ?? []).filter((change) => change.open).at(-1);
  const stage = stageOf(system, open);
  const act = async (which: "accept" | "send") => {
    setActing(which);
    setFailed(null);
    setSaid("");
    try {
      await (which === "accept" ? onAccept() : onSend());
      if (which === "send") setSaid(m["design.review.sentNow"]({ client }));
    } catch {
      setFailed(
        which === "accept" ? m["design.review.acceptFailed"]() : m["design.review.sendFailed"](),
      );
    } finally {
      setActing(null);
    }
  };
  const proposed = system.proposed;
  const when = proposed
    ? (() => {
        const [hour = "", minute = ""] = time(proposed.at, {
          hour: "numeric",
          minute: "2-digit",
          hourCycle: "h23",
        }).split(/\D+/);
        return m["design.proposal.proposedAt"]({
          day: date(proposed.at, { day: "numeric", month: "short" }),
          time: m["design.proposal.clock"]({ hour: String(Number(hour)), minute }),
        });
      })()
    : "";
  const proposer =
    proposed && proposed.by !== "koklo" && proposed.name
      ? m["design.proposal.stepProposedBy"]({ name: proposed.name })
      : m["design.proposal.stepProposed"]();
  const byLight = [...system.colors].sort((a, b) => luminanceOf(b.value) - luminanceOf(a.value));
  const { titles, text } = system.typography;
  const fonts =
    titles.font === text.font
      ? titles.font
      : m["design.proposal.fonts"]({ titles: titles.font, text: text.font });
  const dismiss = async () => {
    setDismissing(true);
    setDismissFailed(false);
    try {
      await onDismiss();
    } catch {
      setDismissFailed(true);
      setDismissing(false);
    }
  };
  return (
    <div style={{ ...PAGE, gap: 20 }}>
      <div style={HEAD}>
        <div style={{ ...HEADING, gap: 4, flex: "1 1 420px", maxInlineSize: 760 }}>
          {stage === "validated" ? (
            <>
              <h1 style={H1}>{m["design.review.validatedTitle"]()}</h1>
              <p style={{ ...LEAD, lineHeight: 1.47 }}>
                {m["design.review.validatedLine"]({
                  client,
                  date: system.validated ? day(system.validated.at).replace(/\.$/, "") : "",
                })}
              </p>
            </>
          ) : (
            <>
              <h1 style={H1}>{m["design.proposal.title"]()}</h1>
              <p style={{ ...LEAD, lineHeight: 1.47 }}>{proposalLine(m, system, client)}</p>
            </>
          )}
        </div>
        {canWrite ? (
          <div style={ACTIONS}>
            {stage === "proposed" ? (
              <Button
                variant="quiet"
                disabled={running || dismissing || acting !== null}
                onClick={() => void dismiss()}
                style={{ fontSize: 15 }}
              >
                {m["design.proposal.dismiss"]()}
              </Button>
            ) : null}
            <Button
              disabled={running || dismissing || acting !== null}
              onClick={onAskKoklo}
              style={{ fontSize: 15 }}
            >
              {m["design.proposal.edit"]()}
            </Button>
            {stage === "proposed" ? (
              <Button
                variant="primary"
                disabled={running || dismissing || acting !== null}
                aria-busy={acting === "accept" || undefined}
                onClick={() => void act("accept")}
                style={{ fontSize: 15 }}
              >
                {m["design.proposal.accept"]()}
              </Button>
            ) : stage === "accepted" || stage === "change" ? (
              <Button
                variant="primary"
                disabled={acting !== null}
                aria-busy={acting === "send" || undefined}
                onClick={() => void act("send")}
                style={{ fontSize: 15 }}
              >
                {m["design.review.send"]({ client })}
              </Button>
            ) : stage === "sent" && system.sent ? (
              <span style={{ paddingInline: 8, fontSize: 15, color: "var(--ko-muted)" }}>
                {m["design.review.withClient"]({ client, day: day(system.sent.at) })}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      <p role="status" className="ko-visually-hidden">
        {said}
      </p>
      {failed ? (
        <p role="alert" style={{ margin: 0, fontSize: 14 }}>
          {failed}
        </p>
      ) : null}
      {dismissFailed ? (
        <p role="alert" style={{ margin: 0, fontSize: 14 }}>
          {m["design.proposal.dismissFailed"]()}
        </p>
      ) : null}
      <ol style={{ ...STEPS, padding: "16px 18px" }} aria-label={m["design.proposal.steps"]()}>
        <Step state="done" number={1} name={proposer} detail={when} />
        <Step
          state={stage === "proposed" ? "now" : "done"}
          number={2}
          name={m["design.proposal.stepReviewed"]()}
          detail={
            stage === "proposed"
              ? m["design.proposal.stepReviewedNow"]()
              : system.accepted?.name
                ? m["design.review.stepAcceptedBy"]({ name: firstNameOf(system.accepted.name) })
                : m["design.review.stepAccepted"]()
          }
        />
        <Step
          state={stage === "validated" ? "done" : stage === "proposed" ? "todo" : "now"}
          number={3}
          name={m["design.proposal.stepValidated"]({ client })}
          detail={
            stage === "validated" && system.validated
              ? m["design.review.stepValidatedOn"]({ day: day(system.validated.at) })
              : stage === "change" && open
                ? m["design.review.stepChange"]({ day: day(open.at) })
                : stage === "sent" && system.sent
                  ? m["design.review.stepSent"]({ day: day(system.sent.at) })
                  : m["design.proposal.stepValidatedWhen"]()
          }
        />
      </ol>
      {stage === "change" && open ? (
        <OpenChange change={open} client={client} day={day(open.at)} m={m} />
      ) : null}
      <div style={COLUMNS}>
        <div style={LEFT}>
          <Section title={m["design.proposal.colors"]()}>
            <ul style={SWATCHES}>
              {system.colors.map((color) => (
                <li key={color.name} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span aria-hidden="true" style={{ ...SWATCH, background: color.value }} />
                  <strong style={{ fontSize: 14, fontWeight: 600 }}>{color.name}</strong>
                  <code
                    style={{
                      fontFamily: "var(--ko-font-mono)",
                      fontSize: 13,
                      color: "var(--ko-muted)",
                    }}
                  >
                    {color.value}
                  </code>
                  <span style={{ fontSize: 13, lineHeight: "19px", color: "var(--ko-muted)" }}>
                    {color.usage}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
          <Section title={m["design.proposal.typography"]()}>
            <div
              style={{
                ...SAMPLE,
                background: byLight[0]?.value,
                color: byLight.at(-1)?.value,
              }}
            >
              <span
                style={{
                  fontFamily: `"${titles.font}", ${titles.fallback || "serif"}`,
                  fontWeight: titles.weight,
                  fontSize: 26,
                  lineHeight: 1.2,
                }}
              >
                {system.sample?.title ?? m["design.proposal.sampleTitle"]()}
              </span>
              <span
                style={{
                  fontFamily: `"${text.font}", ${text.fallback || "sans-serif"}`,
                  fontWeight: text.weight,
                  fontSize: 15,
                }}
              >
                {system.sample?.text ?? m["design.proposal.sampleText"]()}
              </span>
              <span style={{ marginInlineStart: "auto", fontSize: 13, opacity: 0.72 }}>
                {fonts}
              </span>
            </div>
          </Section>
          <Section
            title={m["design.proposal.components"]({ count: system.components.length })}
            style={{ marginBlockStart: -2, gap: 11 }}
          >
            <ul style={CHIPS}>
              {system.components.map((component) => (
                <li key={component.name} style={CHIP} title={component.role || undefined}>
                  {component.name}
                </li>
              ))}
            </ul>
          </Section>
        </div>
        <aside style={WHY} aria-labelledby="design-why">
          <h2
            id="design-why"
            style={{
              ...ROW,
              ...KOKLO_TEXT,
              gap: 8,
              margin: 0,
              fontSize: 15,
              fontWeight: 600,
            }}
          >
            <Icon name="auto_awesome" size={20} />
            {m["design.proposal.why"]()}
          </h2>
          {system.why.map((reason) => (
            <p key={reason} style={{ margin: 0 }}>
              {reason}
            </p>
          ))}
          {running ? (
            <ProposalProgress another m={m} />
          ) : asking ? (
            <Direction
              onCancel={() => setAsking(false)}
              onPropose={(direction) => {
                setAsking(false);
                onPropose(direction);
              }}
              m={m}
            />
          ) : canWrite && stage === "proposed" ? (
            <button type="button" style={LINK} onClick={() => setAsking(true)}>
              {m["design.proposal.another"]()}
            </button>
          ) : null}
          {proposing.kind === "failed" ? (
            <ProposalFailure failure={proposing} kept onAddKey={onAddKey} m={m} />
          ) : null}
        </aside>
      </div>
    </div>
  );
}
