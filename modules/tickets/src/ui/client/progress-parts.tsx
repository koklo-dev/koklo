import type { bindMessages } from "@koklo/kit";
import { Icon, type useFormat } from "@koklo/ui";
import type { CSSProperties } from "react";
import type { Readiness } from "../../domain/progress.ts";
import { monthPartOf } from "../../domain/progress.ts";
import type { ticketsMessages } from "../../messages.ts";
import type { ProgressRead } from "../../operations/progress.ts";

export type Messages = ReturnType<typeof bindMessages<typeof ticketsMessages>>;
export type ProgressGroup = ProgressRead["groups"][number];
export type ProgressFeature = ProgressGroup["features"][number];

// The boards' tokens (FinMarieAvancement*); a module ships no stylesheet.
export const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  minBlockSize: "100%",
  padding: "34px clamp(16px, 4cqi, 40px) 24px",
};
/** The overview and a feature stop where the boards stop them, short of the window's end. */
export const NARROW: CSSProperties = { maxInlineSize: 880 };
export const H1: CSSProperties = {
  margin: 0,
  fontSize: 28,
  fontWeight: 600,
  letterSpacing: "-0.02em",
  lineHeight: 1.2,
};
export const H2: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600 };
export const MUTED: CSSProperties = { margin: 0, color: "var(--ko-muted)" };
export const STRONG: CSSProperties = { fontWeight: 600 };
export const ROW: CSSProperties = { display: "flex", alignItems: "center", gap: 12 };
export const BOX: CSSProperties = {
  margin: 0,
  padding: 0,
  listStyle: "none",
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
  overflow: "hidden",
};
const ROUND_BUTTON: CSSProperties = {
  flex: "none",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  inlineSize: 40,
  blockSize: 40,
  padding: 0,
  border: "1px solid var(--ko-border)",
  borderRadius: 20,
  background: "transparent",
  color: "var(--ko-text)",
  cursor: "pointer",
};
const KOKLO_LINK: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "8px 4px",
  border: 0,
  background: "transparent",
  color: "var(--ko-koklo-text)",
  font: "inherit",
  fontSize: 15,
  fontWeight: 600,
  cursor: "pointer",
};

/** A feature's or a group's readiness in its words and colour: green when ready, the text's colour otherwise. */
export function ReadinessWord({
  state,
  group = false,
  m,
}: {
  state: Readiness;
  /** A group reads `Prêt`, a feature `Prête`. */
  group?: boolean;
  m: Messages;
}) {
  const label =
    state === "ready"
      ? group
        ? m["tickets.readiness.groupReady"]()
        : m["tickets.readiness.ready"]()
      : state === "building"
        ? m["tickets.readiness.building"]()
        : m["tickets.readiness.coming"]();
  return (
    <strong
      style={{
        ...STRONG,
        fontSize: 14,
        color: state === "ready" ? "var(--ko-green-text)" : "var(--ko-text)",
      }}
    >
      {label}
    </strong>
  );
}

/** How many features of a group are ready, as a bar: green once all are, dark while it is being built. */
export function ReadyBar({ ready, total }: { ready: number; total: number }) {
  const share = total === 0 ? 0 : ready / total;
  return (
    <span
      aria-hidden="true"
      style={{
        display: "block",
        blockSize: 4,
        borderRadius: 2,
        background: "var(--ko-sunken)",
        overflow: "hidden",
      }}
    >
      <span
        style={{
          display: "block",
          blockSize: "100%",
          inlineSize: `${share * 100}%`,
          borderRadius: 2,
          background: share === 1 ? "var(--ko-green)" : "var(--ko-text)",
        }}
      />
    </span>
  );
}

/** A round button with one icon (back, previous, next). */
export function RoundButton({
  icon,
  label,
  onClick,
  disabled,
  directional,
  shortcut,
}: {
  icon: string;
  label: string;
  onClick(): void;
  disabled?: boolean;
  directional?: boolean;
  shortcut?: string;
}) {
  return (
    <button
      type="button"
      style={{ ...ROUND_BUTTON, ...(disabled ? { opacity: 0.45, cursor: "default" } : {}) }}
      aria-label={label}
      title={label}
      disabled={disabled}
      aria-keyshortcuts={shortcut}
      onClick={onClick}
    >
      <Icon name={icon} {...(directional ? { directional: true } : {})} />
    </button>
  );
}

/** "Un mot pas clair ?": opens Koklo, who explains in her words what the page says (as on her other pages, KO-308). */
export function UnclearButton({ m, onAsk }: { m: Messages; onAsk(): void }) {
  return (
    <button type="button" style={KOKLO_LINK} onClick={onAsk}>
      <Icon name="auto_awesome" size={18} />
      {m["tickets.progress.unclear"]()}
    </button>
  );
}

type Format = ReturnType<typeof useFormat>;

/** `le 2 févr.`: an instant, said as her day. */
const dayOf = (format: Format, at: string) => format.date(at, { day: "numeric", month: "short" });
/** `24 févr.`: a calendar date of the sprints. */
const calendarOf = (format: Format, date: string) =>
  format.calendarDate(date, { day: "numeric", month: "short" });

export const STEP_IDS = [
  "idea",
  "preparation",
  "validation",
  "construction",
  "trials",
  "live",
] as const;
type StepId = (typeof STEP_IDS)[number];

const CURRENT_STEP: Record<ProgressRead["current"], StepId> = {
  construction: "construction",
  acceptance: "trials",
  delivery: "live",
};

/** Each step's name, the line under it, and whether it is done, current or to come. */
export function stepsOf(m: Messages, format: Format, data: ProgressRead) {
  const { steps } = data;
  const current = STEP_IDS.indexOf(CURRENT_STEP[data.current]);
  const detail: Record<StepId, string> = {
    idea: steps.idea ? m["tickets.step.on"]({ date: dayOf(format, steps.idea) }) : "",
    preparation: steps.preparation
      ? m["tickets.step.on"]({ date: dayOf(format, steps.preparation) })
      : "",
    validation: steps.validation
      ? m["tickets.step.signed"]({ date: dayOf(format, steps.validation) })
      : "",
    construction: steps.construction
      ? m["tickets.step.until"]({ date: calendarOf(format, steps.construction) })
      : "",
    trials:
      steps.trials && steps.trialsEnd
        ? m["tickets.step.between"]({
            from: calendarOf(format, steps.trials),
            to: calendarOf(format, steps.trialsEnd),
          })
        : steps.trials
          ? m["tickets.step.around"]({ date: calendarOf(format, steps.trials) })
          : "",
    live: steps.live
      ? m["tickets.step.month"]({
          part: monthPartOf(steps.live),
          month: format.calendarDate(steps.live, { month: "long" }),
        })
      : "",
  };
  const names: Record<StepId, string> = {
    idea: m["tickets.step.idea"](),
    preparation: m["tickets.step.preparation"](),
    validation: m["tickets.step.validation"](),
    construction: m["tickets.step.construction"](),
    trials: m["tickets.step.trials"](),
    live: m["tickets.step.live"](),
  };
  return STEP_IDS.map((id, index) => ({
    id,
    name: names[id],
    detail: detail[id],
    state: index < current ? "done" : index === current ? "current" : "coming",
  })) as readonly {
    id: StepId;
    name: string;
    detail: string;
    state: "done" | "current" | "coming";
  }[];
}

/** The lead line: the next step and when, and the features ready out of all; or that everything is ready. */
export function leadOf(m: Messages, format: Format, data: ProgressRead) {
  const next = data.steps.trials
    ? m["tickets.progress.next"]({ date: calendarOf(format, data.steps.trials) })
    : m["tickets.progress.nextSoon"]();
  const ready = m["tickets.progress.ready"](data.features);
  const all = data.features.total > 0 && data.features.ready === data.features.total;
  return { next, ready, all };
}
