import { WindowPane } from "@koklo/shell";
import { Button, Icon, useFormat } from "@koklo/ui";
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react";
import {
  addComponent,
  type EditIssue,
  editIssues,
  editOf,
  HEX,
  renameColor,
  type SystemEdit,
  setLook,
  unchanged,
} from "../../domain/edit.ts";
import { FREE_FONTS, freeFontOf } from "../../domain/fonts.ts";
import type { ComponentLook, Typeface } from "../../domain/spec.ts";
import type { SystemRead } from "../../operations/read.ts";
import { ComponentSample, fontOf, type SampleState, useSystemFonts } from "../render/samples.tsx";
import {
  contrastOf,
  kindOf,
  LOOK_PARTS,
  lookOf,
  nameOfColor,
  paletteOf,
  sizeOf,
  textOn,
} from "../render/tokens.ts";
import { sampleWordsOf } from "./charte.tsx";
import { H1, H2, HEADING, LEAD, PAGE, ROW } from "./styles.ts";
import type { Messages } from "./words.ts";

/** What is selected on the page: a colour, a typeface or a component; null before anything is touched. */
export type Selection =
  | { readonly kind: "color"; readonly index: number }
  | { readonly kind: "typography"; readonly which: "titles" | "text" }
  | { readonly kind: "component"; readonly index: number }
  | null;

/** How a save ended, as the screen reads the operation's answer. */
export type SaveResult =
  | { readonly kind: "saved" }
  | { readonly kind: "conflict" }
  | { readonly kind: "invalid" }
  | { readonly kind: "failed" };

type Saving =
  | { readonly kind: "idle" }
  | { readonly kind: "saving" }
  | { readonly kind: "failed" }
  | { readonly kind: "invalid" }
  | { readonly kind: "conflict" };

/** The blue outline of what is selected (FinDesignModifier), in light and dark. */
const SELECTED = "light-dark(#2563EB, #3B82F6)";
/** The inspector's column: 300 px, as the boards draw it. */
const PANE_WIDTH = 300;

const HEAD: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  flexWrap: "wrap",
  gap: 16,
};
const ACTIONS: CSSProperties = {
  ...ROW,
  gap: 10,
  marginInlineStart: "auto",
  paddingBlockStart: 12,
};
const SECTION: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 8,
  minInlineSize: 0,
};
const GRID = (min: number, columns: number): CSSProperties => ({
  display: "grid",
  gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, max(${min}px, calc((100% - ${(columns - 1) * 14}px) / ${columns}))), 1fr))`,
  gap: "12px 14px",
  margin: 0,
  padding: 0,
  listStyle: "none",
});
/** A tile of the page: the whole element is the button that selects it. */
const TILE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  alignItems: "stretch",
  inlineSize: "100%",
  margin: 0,
  padding: 7,
  border: 0,
  borderRadius: 12,
  background: "transparent",
  color: "var(--ko-text)",
  fontFamily: "inherit",
  textAlign: "start",
  cursor: "pointer",
};
const selectedTile = (selected: boolean): CSSProperties =>
  selected ? { boxShadow: `inset 0 0 0 2px ${SELECTED}` } : {};
const NOTE: CSSProperties = { fontSize: 13, lineHeight: "18px", color: "var(--ko-muted)" };

/** The inspector's parts: a small caption and the field's box. */
const LABEL: CSSProperties = { fontSize: 13, color: "var(--ko-muted)" };
const BOX: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  alignItems: "center",
  gap: 8,
  inlineSize: "100%",
  minBlockSize: 38,
  paddingInline: 10,
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 10,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  fontSize: 14,
};
const BARE: CSSProperties = {
  flex: 1,
  minInlineSize: 0,
  blockSize: 36,
  padding: "0 0 2px",
  boxSizing: "border-box",
  border: 0,
  background: "transparent",
  color: "inherit",
  fontFamily: "inherit",
  outlineOffset: 2,
};
const SELECT: CSSProperties = {
  ...BOX,
  appearance: "none",
  paddingBlock: "0 2px",
  paddingInlineEnd: 32,
  fontFamily: "inherit",
  fontSize: 14,
  cursor: "pointer",
};
const DOT = (value: string): CSSProperties => ({
  flex: "0 0 auto",
  inlineSize: 20,
  blockSize: 20,
  borderRadius: 6,
  background: value,
  boxShadow: "inset 0 0 0 1px rgba(0,0,0,.12)",
});
const ISSUE: CSSProperties = { fontSize: 13, lineHeight: "18px", color: "var(--ko-red-text)" };

const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;
const FALLBACKS = [
  "Georgia",
  "Times New Roman",
  "system-ui",
  "Arial",
  "Helvetica",
  "serif",
  "sans-serif",
];

const weightName = (m: Messages, weight: number) => {
  const near = WEIGHTS.reduce((best, item) =>
    Math.abs(item - weight) < Math.abs(best - weight) ? item : best,
  );
  return m[`design.weight.w${near}`]();
};

/** `edit` as the renderer reads a system: the edit's colours, typefaces and components. */
const tokensOf = (edit: SystemEdit) => ({
  colors: edit.colors,
  typography: edit.typography,
  components: edit.components,
});

function Field({
  label,
  children,
  issue,
}: {
  label: string;
  children: (id: string) => ReactNode;
  issue?: string | undefined;
}) {
  const id = useId();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <label htmlFor={id} style={LABEL}>
        {label}
      </label>
      {children(id)}
      {issue ? <span style={ISSUE}>{issue}</span> : null}
    </div>
  );
}

/** A text field in its box. */
function TextBox({
  id,
  value,
  onChange,
  disabled,
  before,
  label,
}: {
  id?: string;
  value: string;
  onChange(value: string): void;
  disabled: boolean;
  before?: ReactNode;
  label?: string;
}) {
  return (
    <span style={BOX}>
      {before}
      <input
        id={id}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        style={BARE}
      />
    </span>
  );
}

/**
 * A number typed as text (`14`, `1,15`): what is typed stays while it is typed, the edit takes it once it reads as a
 * number in range; the field shows the edit's value again when it loses focus.
 */
function NumberInput({
  id,
  value,
  onChange,
  disabled,
  label,
  decimal = false,
  min,
  max,
  width,
}: {
  id?: string;
  value: number;
  onChange(value: number): void;
  disabled: boolean;
  label?: string;
  decimal?: boolean;
  min: number;
  max: number;
  width?: number;
}) {
  const { number } = useFormat();
  const shown = decimal ? number(value, { maximumFractionDigits: 2 }) : String(value);
  const [text, setText] = useState(shown);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!typing) setText(shown);
  }, [shown, typing]);
  const parse = (raw: string) => {
    const clean = raw.trim().replace(",", ".");
    if (!(decimal ? /^\d+(\.\d+)?$/ : /^\d+$/).test(clean)) return undefined;
    const read = Number(clean);
    return read >= min && read <= max ? read : undefined;
  };
  return (
    <input
      id={id}
      aria-label={label}
      inputMode={decimal ? "decimal" : "numeric"}
      value={text}
      disabled={disabled}
      aria-invalid={parse(text) === undefined || undefined}
      onFocus={() => setTyping(true)}
      onBlur={() => {
        setTyping(false);
        setText(shown);
      }}
      onChange={(event) => {
        setText(event.target.value);
        const read = parse(event.target.value);
        if (read !== undefined) onChange(read);
      }}
      style={{ ...BARE, ...(width ? { flex: "0 0 auto", inlineSize: width } : {}) }}
    />
  );
}

/** `14 px`: a size in px in its box. */
function PxBox(props: Parameters<typeof NumberInput>[0] & { m: Messages }) {
  const { m, ...input } = props;
  return (
    <span style={{ ...BOX, gap: 4 }}>
      <NumberInput {...input} width={Math.max(2, String(input.value).length) * 8.4 + 1} />
      <span aria-hidden="true">{m["design.inspector.px"]()}</span>
    </span>
  );
}

/** A native list in a box, its chevron drawn; `swatch` shows the colour chosen. */
function Choice({
  id,
  value,
  onChange,
  disabled,
  swatch,
  label,
  children,
}: {
  id?: string;
  value: string;
  onChange(value: string): void;
  disabled: boolean;
  swatch?: string | undefined;
  label?: string;
  children: ReactNode;
}) {
  return (
    <span style={{ position: "relative", display: "flex", inlineSize: "100%" }}>
      {swatch ? (
        <span
          aria-hidden="true"
          style={{
            ...DOT(swatch),
            position: "absolute",
            insetInlineStart: 11,
            insetBlockStart: "50%",
            transform: "translateY(-50%)",
            pointerEvents: "none",
          }}
        />
      ) : null}
      <select
        id={id}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        style={{ ...SELECT, ...(swatch ? { paddingInlineStart: 38 } : {}) }}
      >
        {children}
      </select>
      <Icon
        name="expand_more"
        size={18}
        aria-hidden="true"
        style={{
          position: "absolute",
          insetInlineEnd: 10,
          insetBlockStart: "50%",
          transform: "translateY(-50%)",
          pointerEvents: "none",
          color: "var(--ko-muted)",
        }}
      />
    </span>
  );
}

/** `Normal`, `Appuyé`, `Désactivé`: one choice, the arrow keys move it (a radio group). */
function StateChoice({
  value,
  onChange,
  disabled,
  m,
}: {
  value: SampleState;
  onChange(value: SampleState): void;
  disabled: boolean;
  m: Messages;
}) {
  const id = useId();
  const states: readonly SampleState[] = ["normal", "pressed", "disabled"];
  const move = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = states[(states.indexOf(value) + step + states.length) % states.length] ?? "normal";
    onChange(next);
    const group = event.currentTarget.parentElement;
    group?.querySelector<HTMLButtonElement>(`[data-state-value="${next}"]`)?.focus();
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <span id={id} style={LABEL}>
        {m["design.inspector.state"]()}
      </span>
      <div
        role="radiogroup"
        aria-labelledby={id}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 2,
          padding: 3,
          borderRadius: 999,
          background: "var(--ko-chip)",
        }}
      >
        {states.map((state) => {
          const checked = state === value;
          return (
            // biome-ignore lint/a11y/useSemanticElements: a segmented choice drawn as the board's pill, with roving focus like the Kit's own radio groups.
            <button
              key={state}
              type="button"
              role="radio"
              aria-checked={checked}
              data-state-value={state}
              tabIndex={checked ? 0 : -1}
              disabled={disabled}
              onClick={() => onChange(state)}
              onKeyDown={move}
              style={{
                blockSize: 30,
                padding: "0 0 2px",
                border: 0,
                borderRadius: 999,
                background: checked ? "var(--ko-raised)" : "transparent",
                boxShadow: checked ? "var(--ko-shadow-segment)" : "none",
                color: "var(--ko-text)",
                fontFamily: "inherit",
                fontSize: 13,
                fontWeight: checked ? 600 : 400,
                cursor: "pointer",
              }}
            >
              {m[`design.inspector.${state}`]()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The inspector's head: what kind of element, then its name. */
function PaneHead({ kind, name }: { kind: string; name: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={LABEL}>{kind}</span>
      <h2 style={{ ...H2, overflowWrap: "anywhere" }}>{name}</h2>
    </div>
  );
}

const issueOf = (
  m: Messages,
  issues: readonly EditIssue[],
  match: (issue: EditIssue) => boolean,
) => {
  const found = issues.find(match);
  return found ? m[found.key]() : undefined;
};

function ColorInspector({
  edit,
  index,
  issues,
  onEdit,
  busy,
  m,
}: {
  edit: SystemEdit;
  index: number;
  issues: readonly EditIssue[];
  onEdit(edit: SystemEdit): void;
  busy: boolean;
  m: Messages;
}) {
  const { number } = useFormat();
  const color = edit.colors[index];
  const [hex, setHex] = useState(color?.value.toUpperCase() ?? "");
  useEffect(() => setHex(color?.value.toUpperCase() ?? ""), [color?.value]);
  if (!color) return null;
  const set = (change: Partial<SystemEdit["colors"][number]>) =>
    onEdit({
      ...edit,
      colors: edit.colors.map((item, at) => (at === index ? { ...item, ...change } : item)),
    });
  const palette = paletteOf(edit);
  const on = textOn(color.value, palette);
  const ratio = contrastOf(color.value, on);
  // Rounded down, so a ratio shown as 4,5 always passes.
  const shown = number(Math.floor(ratio * 10) / 10, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const onName = (nameOfColor(edit, on) ?? on).toLocaleLowerCase();
  const passes = ratio >= 4.5;
  const mine = (issue: EditIssue) => "index" in issue && issue.index === index;
  return (
    <>
      <PaneHead kind={m["design.inspector.color"]()} name={color.name || "—"} />
      <Field
        label={m["design.inspector.name"]()}
        issue={issueOf(
          m,
          issues,
          (issue) => mine(issue) && issue.key !== "design.issue.colorValue",
        )}
      >
        {(id) => (
          <TextBox
            id={id}
            value={color.name}
            disabled={busy}
            onChange={(name) => onEdit(renameColor(edit, index, name))}
          />
        )}
      </Field>
      <Field
        label={m["design.inspector.value"]()}
        issue={HEX.test(hex) ? undefined : m["design.issue.colorValue"]()}
      >
        {(id) => (
          <TextBox
            id={id}
            value={hex}
            disabled={busy}
            onChange={(typed) => {
              const next = typed.trim().startsWith("#") ? typed.trim() : `#${typed.trim()}`;
              setHex(typed.toUpperCase());
              if (HEX.test(next)) set({ value: next.toUpperCase() });
            }}
            before={
              <span style={{ position: "relative", display: "inline-flex" }}>
                <span aria-hidden="true" style={DOT(color.value)} />
                <input
                  type="color"
                  aria-label={m["design.inspector.pick"]()}
                  value={color.value.toLowerCase()}
                  disabled={busy}
                  onChange={(event) => set({ value: event.target.value.toUpperCase() })}
                  style={{
                    position: "absolute",
                    inset: 0,
                    inlineSize: "100%",
                    blockSize: "100%",
                    margin: 0,
                    padding: 0,
                    border: 0,
                    opacity: 0,
                    cursor: "pointer",
                  }}
                />
              </span>
            }
          />
        )}
      </Field>
      <Field label={m["design.inspector.usage"]()}>
        {(id) => (
          <TextBox
            id={id}
            value={color.usage}
            disabled={busy}
            onChange={(usage) => set({ usage })}
          />
        )}
      </Field>
      <p
        role="status"
        style={{ margin: 0, ...NOTE, ...(passes ? {} : { color: "var(--ko-red-text)" }) }}
      >
        {passes
          ? m["design.inspector.contrast"]({ color: onName, ratio: shown })
          : m["design.inspector.contrastLow"]({ color: onName, ratio: shown })}
      </p>
    </>
  );
}

function ComponentInspector({
  edit,
  index,
  added,
  state,
  onState,
  issues,
  onEdit,
  onRemove,
  busy,
  m,
}: {
  edit: SystemEdit;
  index: number;
  /** Added in this edit: its name and role are set here, and it can be taken out again. */
  added: boolean;
  state: SampleState;
  onState(state: SampleState): void;
  issues: readonly EditIssue[];
  onEdit(edit: SystemEdit): void;
  onRemove(): void;
  busy: boolean;
  m: Messages;
}) {
  const [textOpen, setTextOpen] = useState(false);
  const textId = useId();
  const component = edit.components[index];
  if (!component) return null;
  const kind = kindOf(component);
  const parts = LOOK_PARTS[kind];
  const drawn = lookOf(component, tokensOf(edit), kind);
  const current: ComponentLook = component.look ?? {};
  const look = (change: ComponentLook) => onEdit(setLook(edit, index, { ...current, ...change }));
  const text = (change: Partial<NonNullable<ComponentLook["text"]>>) =>
    look({
      text: {
        color:
          current.text?.color ?? nameOfColor(edit, drawn.text.color) ?? edit.colors[0]?.name ?? "",
        size: drawn.text.size,
        weight: drawn.text.weight,
        ...current.text,
        ...change,
      },
    });
  const fillName = nameOfColor(edit, drawn.fill);
  const textName = nameOfColor(edit, drawn.text.color);
  const colorOptions = (none: string | undefined) => (
    <>
      {none === undefined ? (
        <option value="" disabled>
          {m["design.inspector.white"]()}
        </option>
      ) : null}
      {edit.colors.map((color) => (
        <option key={color.name} value={color.name}>
          {color.name}
        </option>
      ))}
    </>
  );
  const rename = (change: { name?: string; role?: string }) =>
    onEdit({
      ...edit,
      components: edit.components.map((item, at) => (at === index ? { ...item, ...change } : item)),
    });
  const mine = (issue: EditIssue) =>
    "index" in issue && issue.index === index && issue.key.startsWith("design.issue.component");
  return (
    <>
      <PaneHead kind={m["design.inspector.component"]()} name={component.name || "—"} />
      {added ? (
        <>
          <Field
            label={m["design.inspector.name"]()}
            issue={issueOf(
              m,
              issues,
              (issue) => mine(issue) && issue.key !== "design.issue.componentColor",
            )}
          >
            {(id) => (
              <TextBox
                id={id}
                value={component.name}
                disabled={busy}
                onChange={(name) => rename({ name })}
              />
            )}
          </Field>
          <Field label={m["design.inspector.role"]()}>
            {(id) => (
              <TextBox
                id={id}
                value={component.role}
                disabled={busy}
                onChange={(role) => rename({ role })}
              />
            )}
          </Field>
        </>
      ) : null}
      {parts.includes("fill") ? (
        <Field label={m["design.inspector.fill"]()}>
          {(id) => (
            <Choice
              id={id}
              value={fillName ?? ""}
              swatch={drawn.fill}
              disabled={busy}
              onChange={(fill) => look({ fill })}
            >
              {colorOptions(fillName)}
            </Choice>
          )}
        </Field>
      ) : null}
      {parts.includes("text") ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <span id={`${textId}-label`} style={LABEL}>
            {m["design.inspector.text"]()}
          </span>
          <button
            type="button"
            aria-expanded={textOpen}
            aria-controls={textId}
            aria-labelledby={`${textId}-label ${textId}-summary`}
            disabled={busy}
            onClick={() => setTextOpen((open) => !open)}
            style={{
              ...BOX,
              fontFamily: "inherit",
              fontSize: 14,
              cursor: "pointer",
              textAlign: "start",
            }}
          >
            <span aria-hidden="true" style={DOT(drawn.text.color)} />
            <span id={`${textId}-summary`} style={{ flex: 1 }}>
              {m["design.inspector.textSummary"]({
                color: textName ?? m["design.inspector.white"](),
                size: drawn.text.size,
                weight: weightName(m, drawn.text.weight).toLocaleLowerCase(),
              })}
            </span>
            <Icon
              name={textOpen ? "expand_less" : "expand_more"}
              size={18}
              aria-hidden="true"
              style={{ color: "var(--ko-muted)" }}
            />
          </button>
          {textOpen ? (
            <div
              id={textId}
              style={{ display: "flex", flexDirection: "column", gap: 8, paddingInlineStart: 10 }}
            >
              <Choice
                label={m["design.inspector.textColor"]()}
                value={textName ?? ""}
                swatch={drawn.text.color}
                disabled={busy}
                onChange={(color) => text({ color })}
              >
                {colorOptions(textName)}
              </Choice>
              <PxBox
                m={m}
                label={m["design.inspector.textSize"]()}
                value={drawn.text.size}
                min={8}
                max={96}
                disabled={busy}
                onChange={(size) => text({ size })}
              />
              <Choice
                label={m["design.inspector.textWeight"]()}
                value={String(drawn.text.weight)}
                disabled={busy}
                onChange={(weight) => text({ weight: Number(weight) })}
              >
                {WEIGHTS.map((weight) => (
                  <option key={weight} value={weight}>
                    {weightName(m, weight)}
                  </option>
                ))}
              </Choice>
            </div>
          ) : null}
        </div>
      ) : null}
      {(
        [
          ["radius", "design.inspector.radius", 0, 100],
          ["height", "design.inspector.height", 16, 200],
          ["padding", "design.inspector.padding", 0, 100],
        ] as const
      )
        .filter(([part]) => parts.includes(part))
        .map(([part, key, min, max]) => (
          <Field key={part} label={m[key]()}>
            {(id) => (
              <PxBox
                m={m}
                id={id}
                value={drawn[part]}
                min={min}
                max={max}
                disabled={busy}
                onChange={(value) => look({ [part]: value })}
              />
            )}
          </Field>
        ))}
      {issueOf(m, issues, (issue) => mine(issue) && issue.key === "design.issue.componentColor") ? (
        <span style={ISSUE}>{m["design.issue.componentColor"]()}</span>
      ) : null}
      <StateChoice value={state} onChange={onState} disabled={busy} m={m} />
      <p style={{ margin: 0, ...NOTE, lineHeight: "19px" }}>{m["design.inspector.states"]()}</p>
      {added ? (
        <Button
          variant="quiet"
          icon="delete"
          disabled={busy}
          onClick={onRemove}
          style={{ alignSelf: "flex-start" }}
        >
          {m["design.inspector.remove"]()}
        </Button>
      ) : null}
    </>
  );
}

function TypographyInspector({
  edit,
  which,
  issues,
  onEdit,
  busy,
  m,
}: {
  edit: SystemEdit;
  which: "titles" | "text";
  issues: readonly EditIssue[];
  onEdit(edit: SystemEdit): void;
  busy: boolean;
  m: Messages;
}) {
  const typeface = edit.typography[which];
  const set = (change: Partial<Typeface>) =>
    onEdit({
      ...edit,
      typography: { ...edit.typography, [which]: { ...typeface, ...change } },
    });
  const size = (support: "phone" | "desktop" | "tablet", value: number) =>
    set({ sizes: { ...typeface.sizes, [support]: value } });
  const free = freeFontOf(typeface.font);
  const fallbacks =
    FALLBACKS.includes(typeface.fallback) || !typeface.fallback
      ? FALLBACKS
      : [typeface.fallback, ...FALLBACKS];
  const mine = (key: EditIssue["key"]) => (issue: EditIssue) =>
    issue.key === key && "typeface" in issue && issue.typeface === which;
  return (
    <>
      <PaneHead
        kind={m["design.inspector.typography"]()}
        name={which === "titles" ? m["design.inspector.titles"]() : m["design.inspector.text"]()}
      />
      <Field
        label={m["design.inspector.font"]()}
        issue={issueOf(m, issues, mine("design.issue.font"))}
      >
        {(id) => (
          <Choice
            id={id}
            value={free?.name ?? typeface.font}
            disabled={busy}
            onChange={(font) => {
              const chosen = freeFontOf(font);
              // A serif takes a serif fallback, a sans-serif a sans-serif one, unless the team chose another.
              const fallback =
                chosen && FREE_FONTS.some((item) => item.fallback === typeface.fallback)
                  ? chosen.fallback
                  : typeface.fallback;
              set({ font, fallback });
            }}
          >
            {free ? null : (
              <option value={typeface.font} disabled>
                {typeface.font}
              </option>
            )}
            {FREE_FONTS.map((font) => (
              <option key={font.name} value={font.name}>
                {font.name}
              </option>
            ))}
          </Choice>
        )}
      </Field>
      <Field label={m["design.inspector.fallback"]()}>
        {(id) => (
          <Choice
            id={id}
            value={typeface.fallback}
            disabled={busy}
            onChange={(fallback) => set({ fallback })}
          >
            {fallbacks.map((fallback) => (
              <option key={fallback} value={fallback}>
                {fallback}
              </option>
            ))}
          </Choice>
        )}
      </Field>
      <Field label={m["design.inspector.weight"]()}>
        {(id) => (
          <Choice
            id={id}
            value={String(typeface.weight)}
            disabled={busy}
            onChange={(weight) => set({ weight: Number(weight) })}
          >
            {WEIGHTS.map((weight) => (
              <option key={weight} value={weight}>
                {weightName(m, weight)}
              </option>
            ))}
          </Choice>
        )}
      </Field>
      <Field
        label={m["design.inspector.size"]()}
        issue={issueOf(m, issues, mine("design.issue.size"))}
      >
        {(id) => (
          <span style={{ ...BOX, gap: 4, flexWrap: "wrap" }}>
            <NumberInput
              id={id}
              label={m["design.inspector.sizeDesktop"]()}
              value={sizeOf(typeface, "desktop")}
              min={8}
              max={200}
              disabled={busy}
              width={18}
              onChange={(value) => size("desktop", value)}
            />
            <span aria-hidden="true">{m["design.inspector.px"]()} ·</span>
            <span aria-hidden="true">{m["design.inspector.phone"]()}</span>
            <NumberInput
              label={m["design.inspector.sizePhone"]()}
              value={sizeOf(typeface, "phone")}
              min={8}
              max={200}
              disabled={busy}
              width={18}
              onChange={(value) => size("phone", value)}
            />
            <span aria-hidden="true">{m["design.inspector.px"]()}</span>
            {typeface.sizes.tablet !== undefined ? (
              <>
                <span aria-hidden="true">· {m["design.inspector.tablet"]()}</span>
                <NumberInput
                  label={m["design.inspector.sizeTablet"]()}
                  value={typeface.sizes.tablet}
                  min={8}
                  max={200}
                  disabled={busy}
                  width={18}
                  onChange={(value) => size("tablet", value)}
                />
                <span aria-hidden="true">{m["design.inspector.px"]()}</span>
              </>
            ) : null}
          </span>
        )}
      </Field>
      <Field label={m["design.inspector.lineHeight"]()}>
        {(id) => (
          <span style={BOX}>
            <NumberInput
              id={id}
              decimal
              value={typeface.lineHeight}
              min={0.8}
              max={3}
              disabled={busy}
              onChange={(lineHeight) => set({ lineHeight })}
            />
          </span>
        )}
      </Field>
      <p style={{ margin: 0, ...NOTE }}>{m["design.inspector.free"]()}</p>
    </>
  );
}

/** `design.system`'s answer, as the edit page reads it. */
export interface EditRead {
  readonly canWrite: boolean;
  readonly system: SystemRead;
  readonly client: string | null;
}

/**
 * "Modifier la charte" (boards FinDesignModifier, FinDesignModifierComposant, FinDesignModifierTypo, KO-705): the
 * charte's colours, typefaces and components, each one a tile; touching one selects it (a blue outline) and opens its
 * inspector in the window's end column (`WindowPane`, rule "one window, one block"). Every change stays here until
 * "Enregistrer", which writes the next revision; "Annuler" writes nothing. A revision saved meanwhile by someone else
 * puts the page in its conflict state: the edit stays until the person starts again from it.
 */
export function EditPage({
  read,
  onCancel,
  onSave,
  onAskKoklo,
  initial = null,
  m,
}: {
  read: EditRead;
  onCancel(): void;
  onSave(edit: SystemEdit, baseRevision: number): Promise<SaveResult>;
  onAskKoklo(): void;
  initial?: Selection;
  m: Messages;
}) {
  const { system } = read;
  const [base, setBase] = useState(system);
  const [edit, setEdit] = useState<SystemEdit>(() => editOf(system));
  const [selected, setSelected] = useState<Selection>(initial);
  const [state, setState] = useState<SampleState>("normal");
  const [saving, setSaving] = useState<Saving>({ kind: "idle" });
  const fonts = useSystemFonts(edit);
  const issues = useMemo(() => editIssues(edit), [edit]);
  // Someone saved a newer revision meanwhile (real time, or the save said so): the page says it before writing.
  const stale = system.revision !== base.revision;
  const conflict = saving.kind === "conflict" || stale;
  const busy = saving.kind === "saving";
  const words = {
    ...sampleWordsOf(m),
    primary: m["design.render.primaryEdit"](),
    secondary: m["design.render.secondaryEdit"](),
  };
  const palette = paletteOf(edit);
  const select = (next: Selection) => {
    setSelected(next);
    setState("normal");
  };
  const save = async () => {
    if (unchanged(edit, base)) {
      onCancel();
      return;
    }
    if (issues.length > 0) {
      setSaving({ kind: "invalid" });
      return;
    }
    setSaving({ kind: "saving" });
    const result = await onSave(edit, base.revision);
    if (result.kind !== "saved") setSaving({ kind: result.kind });
  };
  const restart = () => {
    setBase(system);
    setEdit(editOf(system));
    setSelected(null);
    setSaving({ kind: "idle" });
  };
  const add = () => {
    const next = addComponent(
      edit,
      m["design.edit.newComponent"](),
      nameOfColor(edit, palette.action),
    );
    setEdit(next);
    select({ kind: "component", index: next.components.length - 1 });
  };
  const removeAdded = (index: number) => {
    setEdit({ ...edit, components: edit.components.filter((_, at) => at !== index) });
    select(null);
  };
  const { titles, text } = edit.typography;
  const sample = system.sample ?? {
    title: m["design.proposal.sampleTitle"](),
    text: m["design.proposal.sampleText"](),
  };
  const isSelected = (kind: NonNullable<Selection>["kind"], key: number | string) =>
    selected?.kind === kind &&
    (selected.kind === "typography" ? selected.which === key : selected.index === key);
  const order = [
    "primary",
    "secondary",
    "field",
    "hour",
    "day",
    "checkbox",
    "steps",
    "card",
    "other",
  ];
  const components = edit.components
    .map((component, index) => ({ component, index, kind: kindOf(component) }))
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.index - b.index);
  const selectedComponent =
    selected?.kind === "component" ? edit.components[selected.index] : undefined;
  return (
    <div
      style={{ ...PAGE, gap: 16, paddingBlockStart: 28 }}
      data-fonts={fonts ? "ready" : "loading"}
    >
      <div style={HEAD}>
        <div style={{ ...HEADING, gap: 2, flex: "1 1 420px" }}>
          <h1 style={H1}>{m["design.edit.title"]()}</h1>
          <p style={{ ...LEAD, lineHeight: 1.47 }}>
            {m["design.edit.lead"]({ next: base.revision + 1 })}
          </p>
        </div>
        <div style={ACTIONS}>
          <Button variant="quiet" disabled={busy} onClick={onCancel} style={{ fontSize: 15 }}>
            {m["design.edit.cancel"]()}
          </Button>
          <Button
            variant="primary"
            disabled={busy || conflict}
            aria-busy={busy || undefined}
            onClick={() => void save()}
            style={{ fontSize: 15 }}
          >
            {busy ? m["design.edit.saving"]() : m["design.edit.save"]()}
          </Button>
        </div>
      </div>
      {conflict ? (
        <div
          role="alert"
          style={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
            padding: "12px 16px",
            borderRadius: 14,
            background: "var(--ko-amber-bg)",
            color: "var(--ko-amber-text)",
            fontSize: 14,
          }}
        >
          <span style={{ flex: "1 1 320px" }}>
            {m["design.edit.conflict"]({ revision: system.revision })}
          </span>
          <Button onClick={restart}>
            {m["design.edit.reload"]({ revision: system.revision })}
          </Button>
        </div>
      ) : saving.kind === "failed" || saving.kind === "invalid" ? (
        <p role="alert" style={{ margin: 0, ...ISSUE, fontSize: 14 }}>
          {saving.kind === "failed" ? m["design.edit.failed"]() : m["design.edit.invalid"]()}
        </p>
      ) : null}
      <section style={{ ...SECTION, gap: 7 }} aria-labelledby="design-edit-colors">
        <h2 id="design-edit-colors" style={H2}>
          {m["design.charte.colors"]()}
        </h2>
        <ul style={{ ...GRID(112, 5), gap: "10px 14px", marginInline: -7 }}>
          {edit.colors.map((color, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a colour is its place in the list; its name changes as it is typed.
            <li key={index} style={{ minInlineSize: 0 }}>
              <button
                type="button"
                aria-pressed={isSelected("color", index)}
                onClick={() => select({ kind: "color", index })}
                style={{ ...TILE, ...selectedTile(isSelected("color", index)) }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    display: "block",
                    blockSize: 48,
                    borderRadius: 8,
                    background: color.value,
                    boxShadow: "inset 0 0 0 1px var(--ko-border)",
                  }}
                />
                <span
                  style={{
                    marginBlockStart: 6,
                    fontSize: 15,
                    fontWeight: 600,
                    overflowWrap: "anywhere",
                  }}
                >
                  {color.name || "—"}
                </span>
                <code
                  style={{
                    marginBlockStart: 4,
                    fontFamily: "var(--ko-font-mono)",
                    fontSize: 13,
                    color: "var(--ko-muted)",
                  }}
                >
                  {color.value.toUpperCase()}
                </code>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section style={SECTION} aria-labelledby="design-edit-typography">
        <h2 id="design-edit-typography" style={H2}>
          {m["design.charte.typography"]()}
        </h2>
        <ul style={{ ...GRID(260, 2), marginInline: -7 }}>
          {(
            [
              ["titles", titles, [sample.title]],
              ["text", text, [sample.text]],
            ] as const
          ).map(([which, typeface, lines]) => (
            <li key={which} style={{ minInlineSize: 0 }}>
              <button
                type="button"
                aria-pressed={isSelected("typography", which)}
                onClick={() => select({ kind: "typography", which })}
                style={{ ...TILE, ...selectedTile(isSelected("typography", which)) }}
              >
                <span
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    minBlockSize: 54,
                    padding: "6px 14px",
                    borderRadius: 12,
                    background: palette.page,
                    color: palette.ink,
                    fontFamily: fontOf(typeface),
                    fontWeight: typeface.weight,
                    fontSize: sizeOf(typeface),
                    lineHeight: typeface.lineHeight,
                    overflowWrap: "anywhere",
                  }}
                >
                  {lines.map((line) => (
                    <span key={line}>{line}</span>
                  ))}
                </span>
                <span style={{ ...NOTE, marginBlockStart: 5 }}>
                  {m[which === "titles" ? "design.edit.titlesNote" : "design.edit.textNote"]({
                    font: typeface.font,
                    size: sizeOf(typeface),
                  })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section style={SECTION} aria-labelledby="design-edit-components">
        <h2 id="design-edit-components" style={H2}>
          {m["design.charte.components"]()}
        </h2>
        <ul style={{ ...GRID(200, 3), marginInline: -7 }}>
          {components.map(({ component, index, kind }) => (
            <li key={`${index}`} style={{ minInlineSize: 0 }}>
              <button
                type="button"
                aria-pressed={isSelected("component", index)}
                onClick={() => select({ kind: "component", index })}
                style={{ ...TILE, ...selectedTile(isSelected("component", index)) }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    boxSizing: "border-box",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    blockSize: 76,
                    paddingInline: 14,
                    borderRadius: 12,
                    background: palette.page,
                    color: palette.ink,
                    overflow: "hidden",
                    pointerEvents: "none",
                  }}
                >
                  <ComponentSample
                    system={tokensOf(edit)}
                    component={component}
                    kind={kind}
                    words={words}
                    compact
                    state={isSelected("component", index) ? state : "normal"}
                  />
                </span>
                <span style={{ ...NOTE, marginBlockStart: 7, overflowWrap: "anywhere" }}>
                  {component.name || "—"}
                </span>
              </button>
            </li>
          ))}
          {read.canWrite ? (
            <li style={{ minInlineSize: 0, padding: 7 }}>
              <button
                type="button"
                disabled={busy}
                onClick={add}
                style={{
                  ...TILE,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  flexDirection: "row",
                  blockSize: "100%",
                  minBlockSize: 76,
                  border: "1px dashed var(--ko-border-strong)",
                  fontSize: 14,
                  fontWeight: 600,
                  color: "var(--ko-muted)",
                }}
              >
                <Icon name="add" size={16} aria-hidden="true" />
                {m["design.edit.add"]()}
              </button>
            </li>
          ) : null}
        </ul>
      </section>
      <WindowPane width={PANE_WIDTH}>
        <aside
          aria-label={m["design.inspector.label"]()}
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            minBlockSize: 0,
            overflow: "auto",
          }}
        >
          {/* The window's title bar runs on above the inspector, as the boards draw it. */}
          <div
            aria-hidden="true"
            style={{
              flex: "0 0 auto",
              blockSize: 64,
              borderBlockEnd: "1px solid var(--ko-border)",
            }}
          />
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 14,
              flex: 1,
              padding: "23px 20px 20px",
            }}
          >
            {selected === null ? (
              <h2 style={{ ...H2, marginBlockStart: 22 }}>{m["design.edit.nothingTitle"]()}</h2>
            ) : null}
            {selected === null ? (
              <p style={{ margin: 0, ...NOTE }}>{m["design.edit.nothing"]()}</p>
            ) : null}
            {selected?.kind === "color" ? (
              <ColorInspector
                edit={edit}
                index={selected.index}
                issues={issues}
                onEdit={setEdit}
                busy={busy}
                m={m}
              />
            ) : null}
            {selected?.kind === "component" && selectedComponent ? (
              <ComponentInspector
                key={selected.index}
                edit={edit}
                index={selected.index}
                added={selected.index >= base.components.length}
                state={state}
                onState={setState}
                issues={issues}
                onEdit={setEdit}
                onRemove={() => removeAdded(selected.index)}
                busy={busy}
                m={m}
              />
            ) : null}
            {selected?.kind === "typography" ? (
              <TypographyInspector
                edit={edit}
                which={selected.which}
                issues={issues}
                onEdit={setEdit}
                busy={busy}
                m={m}
              />
            ) : null}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                marginBlockStart: "auto",
              }}
            >
              {selected !== null ? (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    padding: "14px 14px 14px",
                    borderRadius: 14,
                    background: "var(--ko-sunken)",
                  }}
                >
                  <strong style={{ fontSize: 14, fontWeight: 600 }}>
                    {selected.kind === "color"
                      ? m["design.inspector.usedColor"]({ count: USED_IN })
                      : selected.kind === "component"
                        ? m["design.inspector.usedComponent"]({ count: USED_IN })
                        : m["design.inspector.usedTypography"]({ count: USED_IN })}
                  </strong>
                  <span style={{ ...NOTE, lineHeight: "19px" }}>
                    {m["design.inspector.usedLine"]({
                      client: read.client ?? m["design.client.fallback"](),
                    })}
                  </span>
                </div>
              ) : null}
              <Button
                variant="quiet"
                className="ko-button--koklo-text"
                icon="auto_awesome"
                onClick={onAskKoklo}
                style={{ alignSelf: "flex-start", fontSize: 15, gap: 6, paddingInline: 0 }}
              >
                {m["design.inspector.ask"]()}
              </Button>
            </div>
          </div>
        </aside>
      </WindowPane>
    </div>
  );
}

/**
 * How many screens use the selected element. A screen records the components and colours it uses with its mockup,
 * drawn from sprint 8 (Mockups): until then no screen holds any, so the box says none and saving lists none.
 */
const USED_IN = 0;
