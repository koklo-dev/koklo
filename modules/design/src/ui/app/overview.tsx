import { Button, Icon, useFormat } from "@koklo/ui";
import type { ReactNode } from "react";
import type { DesignOverview } from "../../operations/read.ts";
import { LogoPicker } from "./logo.tsx";
import { ProposalFailure, ProposalProgress, type Proposing } from "./proposal.tsx";
import {
  BIG,
  CARD,
  CARD_HEAD,
  CARD_LINE,
  CARD_NAME,
  CARDS,
  DOT_DONE,
  DOT_NOW,
  DOT_TODO,
  FILL,
  H1,
  H2,
  HEADING,
  LEAD,
  PAGE,
  SECTION,
  STEP,
  STEP_DETAIL,
  STEP_NAME,
  STEP_TEXT,
  STEPS,
  SUNKEN,
  SUNKEN_TEXT,
  SWATCH,
  SWATCHES,
  TRACK,
} from "./styles.ts";
import {
  type HowLine,
  howLines,
  type Messages,
  overviewLine,
  screensCardLine,
  supportsCard,
  systemCardLine,
} from "./words.ts";

const DAY = { day: "numeric", month: "short" } as const;

function Card({ name, onOpen, children }: { name: string; onOpen(): void; children: ReactNode }) {
  return (
    <li>
      <button type="button" style={CARD} onClick={onOpen}>
        <span style={CARD_HEAD}>
          <span style={CARD_NAME}>{name}</span>
          <Icon name="chevron_right" size={20} directional style={{ color: "var(--ko-muted)" }} />
        </span>
        {children}
      </button>
    </li>
  );
}

function Step({ step }: { step: HowLine }) {
  const dot = step.state === "done" ? DOT_DONE : step.state === "now" ? DOT_NOW : DOT_TODO;
  const number = ["system", "list", "screens", "frozen"].indexOf(step.id) + 1;
  return (
    <li style={STEP} aria-current={step.state === "now" ? "step" : undefined}>
      <span style={dot} aria-hidden="true">
        {step.state === "done" ? <Icon name="check" size={16} /> : number}
      </span>
      <span style={STEP_TEXT}>
        <span
          style={{ ...STEP_NAME, ...(step.state === "todo" ? { color: "var(--ko-muted)" } : {}) }}
        >
          {step.label}
        </span>
        <span style={STEP_DETAIL}>{step.detail}</span>
      </span>
    </li>
  );
}

/** `Comment se fait le Design` and `Ce que l’agent de code reçoit pour chaque écran`, under both states of the page. */
function HowItWorks({ data, m }: { data: DesignOverview; m: Messages }) {
  const { date } = useFormat();
  const day = (iso: string) => date(iso, DAY);
  return (
    <>
      <section style={SECTION} aria-labelledby="design-how">
        <h2 id="design-how" style={H2}>
          {m["design.how.title"]()}
        </h2>
        <ol style={STEPS}>
          {howLines(m, data, day).map((step) => (
            <Step key={step.id} step={step} />
          ))}
        </ol>
      </section>
      <section style={SUNKEN} aria-labelledby="design-agent">
        <h2 id="design-agent" style={H2}>
          {m["design.agent.title"]()}
        </h2>
        <p style={SUNKEN_TEXT}>{m["design.agent.text"]()}</p>
      </section>
    </>
  );
}

/**
 * The Design's overview (board FinDesign): where it stands in one line, the cards Charte, Écrans and Supports, then how
 * the Design is made and what the coding agent receives. The banner `L’écran … est dessiné` comes with the Mockups app
 * (sprint 8).
 */
export function Overview({
  data,
  onOpen,
  m,
}: {
  data: DesignOverview;
  onOpen(path: string): void;
  m: Messages;
}) {
  const { date } = useFormat();
  const day = (iso: string) => date(iso, DAY);
  const { total, validated } = data.screens;
  const [supportsHeadline, supportsLine] = supportsCard(m, data);
  return (
    <div style={PAGE}>
      <div style={HEADING}>
        <h1 style={H1}>{m["design.overview.title"]()}</h1>
        <p style={LEAD}>{overviewLine(m, data)}</p>
      </div>
      <ul style={CARDS}>
        <Card name={m["design.card.system"]()} onOpen={() => onOpen("/system")}>
          {data.system && data.system.colors.length > 0 ? (
            <span style={SWATCHES} aria-hidden="true">
              {data.system.colors.slice(0, 6).map((color) => (
                <span key={color.name} style={{ ...SWATCH, background: color.value }} />
              ))}
            </span>
          ) : null}
          <span style={CARD_LINE}>{systemCardLine(m, data, day)}</span>
        </Card>
        <Card name={m["design.card.screens"]()} onOpen={() => onOpen("/screens")}>
          <span style={BIG}>
            {total === 0
              ? m["design.card.screensNone"]()
              : m["design.card.screensCount"]({ validated, total })}
          </span>
          <span style={TRACK} aria-hidden="true">
            <span
              style={{
                ...FILL,
                inlineSize: `${total === 0 ? 0 : Math.round((validated / total) * 100)}%`,
              }}
            />
          </span>
          <span style={CARD_LINE}>{screensCardLine(m, data)}</span>
        </Card>
        <Card name={m["design.card.supports"]()} onOpen={() => onOpen("/supports")}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>{supportsHeadline}</span>
          <span style={CARD_LINE}>{supportsLine}</span>
        </Card>
      </ul>
      <HowItWorks data={data} m={m} />
    </div>
  );
}

/** "Demander à Koklo de proposer", Koklo at work in its place, or why it could not (with how to add a key). */
export function ProposeButton({
  proposing,
  onPropose,
  onAddKey,
  m,
}: {
  proposing: Proposing;
  onPropose(): void;
  onAddKey(): void;
  m: Messages;
}) {
  if (proposing.kind === "running") return <ProposalProgress another={false} m={m} />;
  return (
    <>
      <Button variant="primary" icon="auto_awesome" onClick={onPropose}>
        {m["design.empty.propose"]()}
      </Button>
      {proposing.kind === "failed" ? (
        <ProposalFailure failure={proposing} kept={false} onAddKey={onAddKey} m={m} />
      ) : null}
    </>
  );
}

/**
 * Before anything exists: one sentence, "Demander à Koklo de proposer" (Koklo proposes the design system, KO-702) and
 * the client's optional logo, which Koklo reads.
 */
export function EmptyOverview({
  data,
  proposing,
  onPropose,
  onAddKey,
  onLogo,
  m,
}: {
  data: DesignOverview;
  proposing: Proposing;
  onPropose(): void;
  onAddKey(): void;
  onLogo(logo: string | null): Promise<void>;
  m: Messages;
}) {
  return (
    <div style={PAGE}>
      <div style={{ ...HEADING, gap: 12, alignItems: "flex-start" }}>
        <h1 style={H1}>{m["design.overview.title"]()}</h1>
        <p style={{ ...LEAD, maxInlineSize: 640 }}>{m["design.empty.text"]()}</p>
        {data.canWrite ? (
          <ProposeButton proposing={proposing} onPropose={onPropose} onAddKey={onAddKey} m={m} />
        ) : null}
      </div>
      <LogoPicker logo={data.logo} canWrite={data.canWrite} onChange={onLogo} m={m} />
      <HowItWorks data={data} m={m} />
    </div>
  );
}
