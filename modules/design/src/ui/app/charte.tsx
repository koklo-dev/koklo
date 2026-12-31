import { Button, Icon, useFormat } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useId } from "react";
import { firstNameOf } from "../../domain/spec.ts";
import type { SystemRead } from "../../operations/read.ts";
import {
  ComponentGallery,
  type SampleWords,
  TypeSample,
  useSystemFonts,
} from "../render/samples.tsx";
import { sizeOf } from "../render/tokens.ts";
import {
  DOT_DONE,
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

const HEAD: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  flexWrap: "wrap",
  gap: 16,
};
const ACTIONS: CSSProperties = { ...ROW, gap: 6, marginInlineStart: "auto", paddingBlockStart: 13 };
const SECTION: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 8,
  minInlineSize: 0,
};
/** Five large swatches side by side (FinDesignCharte), two by two on a phone. */
const SWATCHES: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 112px), 1fr))",
  gap: "16px 14px",
  margin: 0,
  padding: 0,
  listStyle: "none",
};
const SWATCH: CSSProperties = {
  display: "block",
  blockSize: 56,
  borderRadius: 10,
  boxShadow: "inset 0 0 0 1px var(--ko-border)",
};
/** Typographie and Composants side by side, one under the other as the window narrows. */
const COLUMNS: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
  gap: 24,
  alignItems: "start",
};

/** `design.system`'s answer, as the Charte page reads it. */
export interface CharteRead {
  readonly canWrite: boolean;
  readonly system: SystemRead;
  readonly client: string | null;
  /** The client's company: `Charte de Salon Lumière`. */
  readonly product?: string | null;
}

function Section({ title, children, gap }: { title: string; children: ReactNode; gap?: number }) {
  const id = useId();
  return (
    <section style={{ ...SECTION, ...(gap ? { gap } : {}) }} aria-labelledby={id}>
      <h2 id={id} style={H2}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Step({ done, name, detail }: { done: boolean; name: string; detail: string }) {
  return (
    <li style={STEP}>
      <span style={done ? DOT_DONE : DOT_TODO} aria-hidden="true">
        <Icon name="check" size={16} />
      </span>
      <span style={STEP_TEXT}>
        <span style={STEP_NAME}>{name}</span>
        <span style={STEP_DETAIL}>{detail}</span>
      </span>
    </li>
  );
}

/** The words the components show, from the catalog (the board's). */
export const sampleWordsOf = (m: Messages): SampleWords => ({
  primary: m["design.render.primary"](),
  secondary: m["design.render.secondary"](),
  fieldValue: m["design.render.fieldValue"](),
  checkbox: m["design.render.checkbox"](),
  cardTitle: m["design.render.cardTitle"](),
  cardLine: m["design.render.cardLine"](),
});

/**
 * The validated design system (board FinDesignCharte, KO-704): `Charte de Salon Lumière`, its sentence, the three
 * steps checked with their days and names, the five colours (swatch, name, value, usage), the typography sample (each
 * typeface with its font, fallback, size and line height) and every component drawn live from the tokens by the
 * module's renderer. `Demander à Koklo` opens Koklo on the charte; `Modifier` opens the inspector (KO-705).
 */
export function CharterPage({
  read,
  onAskKoklo,
  onEdit,
  m,
}: {
  read: CharteRead;
  onAskKoklo(): void;
  onEdit(): void;
  m: Messages;
}) {
  const { date, number } = useFormat();
  const { system, canWrite } = read;
  const fonts = useSystemFonts(system);
  const client = read.client ?? m["design.client.fallback"]();
  const day = (at: string) =>
    m["design.charte.on"]({ day: date(at, { day: "numeric", month: "short" }) });
  const { titles, text } = system.typography;
  const proposer =
    system.proposed && system.proposed.by !== "koklo" && system.proposed.name
      ? m["design.charte.stepProposedBy"]({ name: firstNameOf(system.proposed.name) })
      : m["design.charte.stepProposed"]();
  const reviewer = system.accepted?.name
    ? m["design.charte.stepReviewedBy"]({ name: firstNameOf(system.accepted.name) })
    : m["design.charte.stepReviewed"]();
  return (
    <div style={{ ...PAGE, gap: 22 }} data-fonts={fonts ? "ready" : "loading"}>
      <div style={HEAD}>
        <div style={{ ...HEADING, gap: 2, flex: "1 1 420px" }}>
          <h1 style={H1}>
            {read.product
              ? m["design.charte.title"]({ product: read.product })
              : m["design.charte.titleAlone"]()}
          </h1>
          <p style={{ ...LEAD, lineHeight: 1.47 }}>{m["design.charte.lead"]()}</p>
        </div>
        <div style={ACTIONS}>
          <Button
            variant="quiet"
            className="ko-button--koklo-text"
            icon="auto_awesome"
            onClick={onAskKoklo}
            style={{ fontSize: 15, gap: 6 }}
          >
            {m["design.charte.ask"]()}
          </Button>
          {canWrite ? (
            <Button variant="primary" onClick={onEdit} style={{ fontSize: 15 }}>
              {m["design.charte.edit"]()}
            </Button>
          ) : null}
        </div>
      </div>
      <ol style={STEPS} aria-label={m["design.charte.steps"]()}>
        <Step done name={proposer} detail={system.proposed ? day(system.proposed.at) : ""} />
        <Step done name={reviewer} detail={system.accepted ? day(system.accepted.at) : ""} />
        <Step
          done
          name={m["design.charte.stepValidated"]({ client })}
          detail={system.validated ? day(system.validated.at) : ""}
        />
      </ol>
      <Section title={m["design.charte.colors"]()}>
        <ul style={SWATCHES}>
          {system.colors.map((color) => (
            <li
              key={color.name}
              style={{ display: "flex", flexDirection: "column", minInlineSize: 0 }}
            >
              <span aria-hidden="true" style={{ ...SWATCH, background: color.value }} />
              <strong style={{ marginBlockStart: 7, fontSize: 15, fontWeight: 600 }}>
                {color.name}
              </strong>
              <code
                style={{
                  marginBlockStart: 6,
                  fontFamily: "var(--ko-font-mono)",
                  fontSize: 13,
                  color: "var(--ko-muted)",
                }}
              >
                {color.value.toUpperCase()}
              </code>
              <span
                style={{
                  marginBlockStart: 5,
                  fontSize: 13,
                  lineHeight: "19px",
                  color: "var(--ko-muted)",
                }}
              >
                {color.usage}
              </span>
            </li>
          ))}
        </ul>
      </Section>
      <div style={COLUMNS}>
        <Section title={m["design.charte.typography"]()} gap={12}>
          <TypeSample
            system={system}
            title={system.sample?.title ?? m["design.proposal.sampleTitle"]()}
            text={system.sample?.text ?? m["design.proposal.sampleText"]()}
            titlesNote={
              titles.fallback
                ? m["design.charte.titlesNote"]({ font: titles.font, fallback: titles.fallback })
                : m["design.charte.titlesNoteAlone"]({ font: titles.font })
            }
            textNote={m["design.charte.textNote"]({
              font: text.font,
              size: number(sizeOf(text)),
              lineHeight: number(text.lineHeight),
            })}
          />
        </Section>
        <Section title={m["design.charte.components"]()} gap={12}>
          {system.components.length > 0 ? (
            <ComponentGallery
              system={system}
              words={sampleWordsOf(m)}
              label={(component) =>
                component.role
                  ? m["design.charte.component"]({ name: component.name, role: component.role })
                  : component.name
              }
            />
          ) : (
            <p style={{ ...LEAD, fontSize: 14 }}>{m["design.charte.noComponents"]()}</p>
          )}
        </Section>
      </div>
    </div>
  );
}

/**
 * `Modifier la charte` until the inspector (KO-705): the page's title and sentence, that touching an element to adjust
 * it comes soon, and Koklo meanwhile. While the system is not validated, it says so and links to the proposal.
 */
export function EditPlaceholder({
  system,
  onAskKoklo,
  onBack,
  m,
}: {
  system: SystemRead | null;
  onAskKoklo(): void;
  onBack(): void;
  m: Messages;
}) {
  const validated = system?.state === "validated";
  return (
    <div style={PAGE}>
      <div style={{ ...HEADING, gap: 4 }}>
        <h1 style={H1}>{m["design.edit.title"]()}</h1>
        <p style={{ ...LEAD, lineHeight: 1.47 }}>
          {m["design.edit.lead"]({ next: (system?.revision ?? 0) + 1 })}
        </p>
      </div>
      <p style={{ ...LEAD, fontSize: 14 }}>
        {validated ? m["design.edit.soon"]() : m["design.edit.notValidated"]()}
      </p>
      <div style={ROW}>
        <Button onClick={onBack}>
          {validated ? m["design.edit.back"]() : m["design.edit.proposal"]()}
        </Button>
        <Button
          variant="quiet"
          className="ko-button--koklo-text"
          icon="auto_awesome"
          onClick={onAskKoklo}
        >
          {m["design.charte.ask"]()}
        </Button>
      </div>
    </div>
  );
}
