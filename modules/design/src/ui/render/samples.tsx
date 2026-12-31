import { Icon, useFormat, useWebFonts, webFontStack } from "@koklo/ui";
import type { CSSProperties, ReactNode } from "react";
import {
  type ComponentColors,
  type ComponentKind,
  type ComponentToken,
  colorsOf,
  DISABLED_OPACITY,
  type DrawnLook,
  galleryRows,
  genericOf,
  kindOf,
  lookOf,
  type Palette,
  paletteOf,
  pressed,
  type SystemTokens,
  sizeOf,
  type Typeface,
  textOn,
} from "./tokens.ts";

/**
 * The small renderer of the design system (KO-704): each component drawn live from the system's tokens, its colours,
 * its text typeface and the charte's states (pressed darkens by 8 %, disabled is drawn at 40 %). The Charte page shows
 * the gallery; the inspector (KO-705) draws one component in a given state; a screen's sheet (KO-709) lists the ones it
 * uses. What it draws is what the coding agent receives: nothing here is styled by Koklo's own theme.
 */

/** A component's state, as the inspector sets it (`Normal`, `Appuyé`, `Désactivé`). */
export type SampleState = "normal" | "pressed" | "disabled";

/** The words the samples show, in the product's terms (the board's, from the catalog), each one replaceable. */
export interface SampleWords {
  readonly primary: string;
  readonly secondary: string;
  /** What the field holds (a name). */
  readonly fieldValue: string;
  readonly checkbox: string;
  readonly cardTitle: string;
  readonly cardLine: string;
}

/** Instants whose times the hour buttons show: 10:30, 11:15 and 9:45 (FinDesignCharte). */
const HOURS = ["2026-11-10T10:30:00Z", "2026-11-10T11:15:00Z", "2026-11-10T09:45:00Z"];
/** Days whose names the day chips show: Tuesday the 10th to Thursday the 12th. */
const DAYS = ["2026-11-10", "2026-11-11", "2026-11-12"] as const;

/** The CSS font of a typeface: the served family, its name, its fallback and the generic family. */
export const fontOf = (typeface: Pick<Typeface, "font" | "fallback">): string =>
  webFontStack(typeface.font, typeface.fallback, genericOf(typeface.fallback));

/**
 * Loads the system's two typefaces from the app (self-hosted, `@koklo/ui`'s web fonts) and says when they are there;
 * until then, and for a font the app does not serve, the page draws the fallback.
 */
export function useSystemFonts(system: Pick<SystemTokens, "typography">): boolean {
  const { titles, text } = system.typography;
  return useWebFonts([titles.font, text.font]);
}

interface Look {
  readonly palette: Palette;
  readonly colors: ComponentColors;
  readonly font: string;
  /** The component as it is drawn: its kind's defaults, then what the team set by hand (KO-705). */
  readonly drawn: DrawnLook;
}

const choice = (look: Look, taken: boolean): CSSProperties => ({
  display: "inline-flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  boxSizing: "border-box",
  borderRadius: look.drawn.radius,
  fontFamily: look.font,
  background: taken ? look.drawn.fill : look.palette.raised,
  color: taken ? look.drawn.text.color : look.palette.ink,
  border: `1px solid ${taken ? look.drawn.border : look.palette.line}`,
});

const stateStyle = (state: SampleState, fill: string): CSSProperties =>
  state === "disabled"
    ? { opacity: DISABLED_OPACITY }
    : state === "pressed"
      ? { background: pressed(fill) }
      : {};

function Button({
  look,
  kind,
  label,
  state,
}: {
  look: Look;
  kind: "primary" | "secondary";
  label: string;
  state: SampleState;
}) {
  const { drawn } = look;
  return (
    <span
      data-sample={kind}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        boxSizing: "border-box",
        blockSize: drawn.height,
        paddingInline: drawn.padding,
        borderRadius: drawn.radius,
        border: `1px solid ${drawn.border}`,
        background: drawn.fill,
        color: drawn.text.color,
        fontFamily: look.font,
        fontSize: drawn.text.size,
        fontWeight: drawn.text.weight,
        whiteSpace: "nowrap",
        ...stateStyle(state, drawn.fill),
      }}
    >
      {label}
    </span>
  );
}

function Hours({
  look,
  component,
  compact,
}: {
  look: Look;
  component: ComponentToken;
  compact: boolean;
}) {
  const { locale } = useFormat();
  const format = new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
  const disabled = !compact && hasState(component, DISABLED);
  const { drawn } = look;
  return (
    <span style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {HOURS.slice(0, disabled ? 3 : 2).map((at, index) => (
        <span
          key={at}
          data-sample={index === 0 ? "hour-selected" : index === 2 ? "hour-disabled" : "hour"}
          style={{
            ...choice(look, index === 0),
            inlineSize: 72,
            blockSize: drawn.height,
            fontSize: drawn.text.size,
            fontWeight: index === 0 ? drawn.text.weight : 500,
            ...(index === 2 ? { opacity: DISABLED_OPACITY, textDecoration: "line-through" } : {}),
          }}
        >
          {format.format(new Date(at))}
        </span>
      ))}
    </span>
  );
}

function Days({ look, compact }: { look: Look; compact: boolean }) {
  const { calendarDate } = useFormat();
  const { drawn } = look;
  return (
    <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {DAYS.slice(0, compact ? 2 : 3).map((day, index) => (
        <span
          key={day}
          data-sample={index === 0 ? "day-selected" : "day"}
          style={{
            ...choice(look, index === 0),
            inlineSize: compact ? 44 : 75,
            blockSize: drawn.height,
          }}
        >
          <span style={{ fontSize: 10, lineHeight: "14px" }}>
            {calendarDate(day, { weekday: "short" })}
          </span>
          <span
            style={{ fontSize: drawn.text.size, fontWeight: drawn.text.weight, lineHeight: "18px" }}
          >
            {calendarDate(day, { day: "numeric" })}
          </span>
        </span>
      ))}
    </span>
  );
}

function Field({
  look,
  label,
  value,
  state,
}: {
  look: Look;
  /** Its label above the field; none when the field is shown alone, named under it (the inspector's page). */
  label: string | null;
  value: string;
  state: SampleState;
}) {
  const { palette, colors, drawn } = look;
  return (
    <span
      data-sample="field"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        inlineSize: "100%",
        fontFamily: look.font,
        ...(state === "disabled" ? { opacity: DISABLED_OPACITY } : {}),
      }}
    >
      {label === null ? null : (
        <span style={{ fontSize: 12, fontWeight: 600, color: palette.ink }}>{label}</span>
      )}
      <span
        style={{
          display: "flex",
          alignItems: "center",
          boxSizing: "border-box",
          blockSize: drawn.height,
          paddingInline: drawn.padding,
          borderRadius: drawn.radius,
          border: `1px solid ${state === "pressed" ? colors.strong : drawn.border}`,
          background: drawn.fill,
          color: drawn.text.color,
          fontSize: drawn.text.size,
          fontWeight: drawn.text.weight,
        }}
      >
        {value}
      </span>
    </span>
  );
}

function Checkbox({ look, label, state }: { look: Look; label: string; state: SampleState }) {
  const { palette, drawn } = look;
  return (
    <span
      data-sample="checkbox"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        fontFamily: look.font,
        fontSize: drawn.text.size,
        fontWeight: drawn.text.weight,
        color: drawn.text.color,
        ...(state === "disabled" ? { opacity: DISABLED_OPACITY } : {}),
      }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          inlineSize: 22,
          blockSize: 22,
          borderRadius: drawn.radius,
          background: state === "pressed" ? pressed(drawn.fill) : drawn.fill,
          color: textOn(drawn.fill, palette),
        }}
      >
        <Icon name="check" size={16} />
      </span>
      {label}
    </span>
  );
}

function Steps({ look }: { look: Look }) {
  const { colors, drawn } = look;
  return (
    <span data-sample="steps" style={{ display: "flex", gap: 6, inlineSize: "100%" }}>
      {[0, 1, 2, 3].map((step) => (
        <span
          key={step}
          style={{
            flex: 1,
            blockSize: 6,
            borderRadius: 3,
            background: step < 2 ? drawn.fill : colors.soft,
          }}
        />
      ))}
    </span>
  );
}

function Card({ look, title, line }: { look: Look; title: string; line: string }) {
  const { palette, colors, drawn } = look;
  return (
    <span
      data-sample="card"
      style={{
        display: "flex",
        alignItems: "stretch",
        gap: 12,
        boxSizing: "border-box",
        inlineSize: "100%",
        maxInlineSize: 320,
        padding: `12px ${drawn.padding}px`,
        borderRadius: drawn.radius,
        border: `1px solid ${drawn.border}`,
        background: drawn.fill,
        fontFamily: look.font,
      }}
    >
      {/* Its detail colour stays a detail: a bar, never text. */}
      <span style={{ inlineSize: 4, borderRadius: 2, background: colors.strong }} />
      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span
          style={{
            fontSize: drawn.text.size,
            fontWeight: drawn.text.weight,
            color: drawn.text.color,
          }}
        >
          {title}
        </span>
        <span style={{ fontSize: 13, color: palette.muted }}>{line}</span>
      </span>
    </span>
  );
}

function Other({ look, component }: { look: Look; component: ComponentToken }) {
  const { drawn } = look;
  return (
    <span
      data-sample="other"
      style={{
        display: "inline-flex",
        alignItems: "center",
        boxSizing: "border-box",
        blockSize: drawn.height,
        paddingInline: drawn.padding,
        borderRadius: drawn.radius,
        background: drawn.fill,
        color: drawn.text.color,
        border: `1px solid ${drawn.border}`,
        fontFamily: look.font,
        fontSize: drawn.text.size,
        fontWeight: drawn.text.weight,
      }}
    >
      {component.name}
    </span>
  );
}

const DISABLED = /^(disabled|d[ée]sactiv[ée]e?|indisponible|unavailable)$/i;
const hasState = (component: ComponentToken, pattern: RegExp) =>
  component.states.some((state) => pattern.test(state.trim()));

/**
 * One component drawn from the system's tokens, as its kind draws it: a button, the hour buttons (one taken, one free,
 * one disabled when the component has that state), the day chips, a field with its label, a checkbox, the steps bar, a
 * card, or for any other component its name in its colours. `state` applies to the buttons, the field and the checkbox.
 */
export function ComponentSample({
  system,
  component,
  words,
  state = "normal",
  kind,
  compact = false,
}: {
  system: SystemTokens;
  component: ComponentToken;
  words: SampleWords;
  state?: SampleState;
  /** Drawn as this kind rather than the one its name says. */
  kind?: ComponentKind;
  /**
   * Drawn in a small tile, named under it (the inspector's page, KO-705): two hours and two days, the field without
   * its label.
   */
  compact?: boolean;
}) {
  const palette = paletteOf(system);
  const drawnKind = kind ?? kindOf(component);
  const look: Look = {
    palette,
    colors: colorsOf(component, system, palette),
    font: fontOf(system.typography.text),
    drawn: lookOf(component, system, drawnKind, palette),
  };
  const samples: Record<ComponentKind, () => ReactNode> = {
    primary: () => <Button look={look} kind="primary" label={words.primary} state={state} />,
    secondary: () => <Button look={look} kind="secondary" label={words.secondary} state={state} />,
    hour: () => <Hours look={look} component={component} compact={compact} />,
    day: () => <Days look={look} compact={compact} />,
    field: () => (
      <Field
        look={look}
        label={compact ? null : component.name}
        value={words.fieldValue}
        state={state}
      />
    ),
    checkbox: () => <Checkbox look={look} label={words.checkbox} state={state} />,
    steps: () => <Steps look={look} />,
    card: () => <Card look={look} title={words.cardTitle} line={words.cardLine} />,
    other: () => <Other look={look} component={component} />,
  };
  return <>{samples[drawnKind]()}</>;
}

/**
 * Every component of the system, drawn on its page colour (FinDesignCharte's `Composants`): the buttons side by side,
 * then the hour buttons, the day chips, the field and the rest, one row each. The drawing is a picture of the charte:
 * it takes no focus and no clicks (`inert`); `label` names each component for assistive technologies.
 */
export function ComponentGallery({
  system,
  words,
  label,
  style,
}: {
  system: SystemTokens;
  words: SampleWords;
  /** What assistive technologies read for a component: its name and its role. */
  label: (component: ComponentToken) => string;
  style?: CSSProperties;
}) {
  const palette = paletteOf(system);
  const rows = galleryRows(system.components);
  return (
    <div
      style={{
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: 12,
        padding: "16px 18px 20px",
        border: "1px solid var(--ko-border)",
        borderRadius: 16,
        background: palette.page,
        color: palette.ink,
        ...style,
      }}
    >
      <ul className="ko-visually-hidden">
        {system.components.map((component) => (
          <li key={component.name}>{label(component)}</li>
        ))}
      </ul>
      <div inert style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {rows.map((row) => (
          <div
            key={row.map((item) => item.component.name).join("|")}
            style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}
          >
            {row.map((item) => (
              <ComponentSample
                key={item.component.name}
                system={system}
                component={item.component}
                kind={item.kind}
                words={words}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The typography sample (FinDesignCharte's `Typographie`): the title in the titles' typeface, then its font and
 * fallback; a line of text in the text's typeface, then its font, size and line height. On the system's page colour,
 * in its ink; the notes in the ink lightened as far as it stays readable.
 */
export function TypeSample({
  system,
  title,
  text,
  titlesNote,
  textNote,
  style,
}: {
  system: SystemTokens;
  title: string;
  text: string;
  titlesNote: string;
  textNote: string;
  style?: CSSProperties;
}) {
  const palette = paletteOf(system);
  const { titles, text: body } = system.typography;
  const note: CSSProperties = {
    margin: 0,
    fontSize: 13,
    lineHeight: "18px",
    color: palette.muted,
  };
  return (
    <div
      style={{
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        padding: "14px 18px 16px",
        border: "1px solid var(--ko-border)",
        borderRadius: 16,
        background: palette.page,
        color: palette.ink,
        ...style,
      }}
    >
      <p
        data-sample="title"
        style={{
          margin: 0,
          fontFamily: fontOf(titles),
          fontWeight: titles.weight,
          fontSize: sizeOf(titles),
          lineHeight: titles.lineHeight,
        }}
      >
        {title}
      </p>
      <p style={{ ...note, marginBlockStart: 6 }}>{titlesNote}</p>
      <p
        data-sample="text"
        style={{
          margin: "14px 0 0",
          fontFamily: fontOf(body),
          fontWeight: body.weight,
          fontSize: sizeOf(body),
          lineHeight: body.lineHeight,
        }}
      >
        {text}
      </p>
      <p style={{ ...note, marginBlockStart: 4 }}>{textNote}</p>
    </div>
  );
}
