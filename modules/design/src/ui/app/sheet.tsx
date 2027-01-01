import {
  Badge,
  Button,
  DEFAULT_WIDTHS,
  MockupFrame as DrawnFrame,
  frameGeometry,
  Icon,
  SkeletonList,
} from "@koklo/ui";
import { type CSSProperties, type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { SupportId } from "../../domain/spec.ts";
import type { Brief } from "../../operations/brief.ts";
import { paletteOf } from "../render/tokens.ts";
import { screenState } from "./screens.tsx";
import { H1, H2, LEAD, PAGE, ROW } from "./styles.ts";
import { capitalized, joined, type Messages, supportName } from "./words.ts";

/** The fields of the sheet the team edits in place (KO-709), through `design.updateScreen`. */
export type SheetField = "components" | "texts" | "states" | "data" | "notes";

export interface SheetPatch {
  readonly components?: readonly string[];
  readonly texts?: readonly string[];
  readonly states?: readonly string[];
  readonly data?: readonly string[];
  readonly notes?: Partial<Record<SupportId, string>>;
}

export type SheetSaveResult = "saved" | "conflict" | "locked" | "failed";

const MUTED = "var(--ko-muted)";
const MONO = "var(--ko-font-mono)";
const COLUMNS: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "flex-start",
  gap: 27,
  marginBlockStart: 1,
};
const RECEIVES: CSSProperties = {
  flex: "1 1 420px",
  minInlineSize: 0,
  display: "flex",
  flexDirection: "column",
  gap: 0,
};
const TABLE: CSSProperties = {
  inlineSize: "100%",
  borderCollapse: "separate",
  borderSpacing: 0,
  border: "1px solid var(--ko-border)",
  borderRadius: 14,
  fontSize: 14,
  lineHeight: "20px",
};
const CELL: CSSProperties = {
  padding: "10px 14px 9px",
  verticalAlign: "top",
  textAlign: "start",
  overflowWrap: "anywhere",
};
const LABEL: CSSProperties = {
  ...CELL,
  inlineSize: "22.6%",
  overflowWrap: "normal",
  fontWeight: 400,
  color: MUTED,
};
const VALUE_BUTTON: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: 8,
  inlineSize: "calc(100% + 16px)",
  margin: "-4px -8px",
  padding: "4px 8px",
  border: 0,
  borderRadius: 8,
  background: "transparent",
  color: "inherit",
  font: "inherit",
  textAlign: "start",
  cursor: "pointer",
};
const INPUT: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  padding: "8px 10px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 10,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 14,
  lineHeight: "20px",
  resize: "vertical",
};
const COMMAND: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  blockSize: 32,
  padding: "0 10px",
  borderRadius: 8,
  background: "var(--ko-sunken)",
  fontFamily: MONO,
  fontSize: 13,
  whiteSpace: "nowrap",
};

/** Below this width the table stacks: each row's name above its value (phone). */
const STACK_BELOW = 440;

/** Whether the element is narrower than `below`, followed as the window resizes. */
function useNarrow(below: number) {
  const ref = useRef<HTMLElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setNarrow(entry.contentRect.width < below);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [below]);
  return { ref, narrow };
}

/** A list said the French way: the first item as written, the next ones starting in lower case ("Chargement, aucun…"). */
export function sentenceList(items: readonly string[]): string {
  return items
    .map((item, index) =>
      index === 0 || /^\p{Lu}{2}/u.test(item) ? item : item.charAt(0).toLowerCase() + item.slice(1),
    )
    .join(", ");
}

/** `S-04 · Réserver · prévu pour v0.1.0`: the journey and the version the screen is planned for. */
function sheetLine(m: Messages, brief: Brief): string {
  const { journey, plannedFor, at } = brief.screen;
  const line = journey
    ? plannedFor
      ? m["design.sheet.line"]({ journey: journey.title, version: plannedFor })
      : m["design.sheet.lineLater"]({ journey: journey.title })
    : plannedFor
      ? m["design.sheet.lineAlone"]({ version: plannedFor })
      : m["design.sheet.lineAloneLater"]();
  return at ? m["design.sheet.lineAt"]({ line, at }) : line;
}

/** "9 textes, dont « Choisissez un créneau » et « Continuer »": how many, the first and the last. */
export function textsLine(m: Messages, texts: readonly string[]): string | undefined {
  const [first] = texts;
  if (first === undefined) return undefined;
  const last = texts.at(-1) ?? first;
  if (texts.length === 1) return m["design.sheet.textsOne"]({ text: first });
  if (texts.length === 2) return m["design.sheet.textsTwo"]({ first, last });
  return m["design.sheet.textsMany"]({ count: texts.length, first, last });
}

/**
 * The mockup's row: "Pas encore dessinée, téléphone et ordinateur" on the supports kept; once drawn (KO-810), "Version 2,
 * téléphone et ordinateur, chez Marie": its revision, the supports drawn and where the screen stands.
 */
export function mockupLine(m: Messages, brief: Brief, client: string): string {
  const drawn = brief.mockup.state === "drawn" && brief.mockup.revision !== null;
  const state = drawn
    ? m["design.sheet.mockupVersion"]({ revision: brief.mockup.revision ?? 0 })
    : m["design.sheet.mockupNotDrawn"]();
  const ids = drawn
    ? brief.mockup.documents.map((document) => document.support)
    : brief.mockup.supports;
  const supports = joined(
    m,
    ids.map((id) => supportName(m, id, true)),
  );
  const line = supports ? m["design.sheet.mockupOn"]({ state, supports }) : state;
  if (!drawn) return line;
  const where =
    brief.screen.state === "with_client"
      ? m["design.sheet.mockupWithClient"]({ client })
      : brief.screen.state === "validated"
        ? m["design.sheet.mockupValidated"]({ client })
        : brief.screen.state === "to_review"
          ? m["design.sheet.mockupToReview"]()
          : null;
  return where ? m["design.sheet.mockupOn"]({ state: line, supports: where }) : line;
}

/** "F-004, F-005, F-006 · 8 critères"; the ids alone when the Functional spec could not count them. */
function featuresLine(m: Messages, brief: Brief): string | undefined {
  if (brief.features.length === 0) return undefined;
  const ids = brief.features.map((feature) => feature.id).join(", ");
  return brief.criteria === null ? ids : m["design.sheet.features"]({ ids, count: brief.criteria });
}

const FIELD_TYPE: CSSProperties = { fontFamily: MONO, fontSize: 13, color: MUTED };
const MISSING: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  paddingInline: 6,
  borderRadius: 6,
  background: "var(--ko-amber-bg)",
  color: "var(--ko-amber-text)",
  fontSize: 13,
};

/**
 * `Données affichées` (KO-1311): the sheet's names, one a line where they were read from the Data deliverable, each with
 * the Data field it is and its type in mono (`creneaux.debut · timestamp`), or flagged `absent des Données`; the names
 * joined where Data is off.
 */
function dataValue(m: Messages, brief: Brief, none: ReactNode): ReactNode {
  const { data } = brief;
  if (data.fields.length === 0) return none;
  if (data.from !== "data") return data.fields.join(", ");
  return data.fields.map((name) => {
    const typed = data.typed.filter((field) => field.name === name);
    return (
      <span key={name} style={{ display: "block" }}>
        {name}{" "}
        {typed.length > 0 ? (
          <span style={FIELD_TYPE}>
            {typed.map((field) => `${field.table}.${field.field} · ${field.type}`).join(", ")}
          </span>
        ) : (
          <span style={MISSING}>
            <Icon name="warning" size={14} />
            {m["design.sheet.dataMissing"]()}
          </span>
        )}
      </span>
    );
  });
}

/** `Opérations appelées` (KO-1311): each operation of the API the screen calls, its key and call in mono. */
function operationsValue(brief: Brief): ReactNode {
  return brief.operations.map((operation) => (
    <span key={operation.id} style={{ display: "block" }}>
      <span style={{ fontFamily: MONO, fontSize: 13 }}>
        {operation.call ? `${operation.id} · ${operation.call}` : operation.id}
      </span>{" "}
      {operation.title}
    </span>
  ));
}

/** The supports a note is written for: the supports kept, else the phone and the desktop. */
const noteSupports = (brief: Brief): SupportId[] =>
  brief.mockup.supports.length > 0 ? [...brief.mockup.supports] : ["phone", "desktop"];

/** How wide the sheet draws the main support's frame (board FinDesignFiche: the phone is 211 px wide). */
const FRAME_WIDTH = { phone: 211, tablet: 280, desktop: 340 } as const;

/**
 * The mockup on the main support (KO-810): the drawn document in its support's frame, scaled to the sheet's column, in
 * the shared sandboxed renderer (no script, no origin); "Pas encore dessiné" in an empty frame, on the page colour of the
 * design system, while that support is not drawn.
 */
function MockupFrame({ brief, m }: { brief: Brief; m: Messages }) {
  const main = brief.mockup.supports[0] ?? brief.mockup.documents[0]?.support ?? "phone";
  const label = m["design.sheet.mockupLabel"]({
    id: brief.screen.id,
    support: supportName(m, main, true),
  });
  const document = brief.mockup.documents.find((item) => item.support === main);
  if (brief.mockup.state === "drawn" && document) {
    const width = brief.supports.find((support) => support.id === main)?.width;
    const geometry = frameGeometry(main, width ?? DEFAULT_WIDTHS[main]);
    const scale = FRAME_WIDTH[main] / geometry.width;
    return (
      <figure
        aria-label={label}
        data-support={main}
        data-mockup="drawn"
        style={{
          flex: "none",
          margin: 0,
          inlineSize: FRAME_WIDTH[main],
          blockSize: Math.round(geometry.height * scale),
        }}
      >
        <DrawnFrame html={document.html} geometry={geometry} scale={scale} title={label} />
      </figure>
    );
  }
  const palette = brief.system ? paletteOf(brief.system) : undefined;
  const desktop = main === "desktop";
  return (
    <figure
      aria-label={label}
      data-support={main}
      style={{
        boxSizing: "border-box",
        flex: "none",
        margin: 0,
        inlineSize: FRAME_WIDTH[main],
        blockSize: desktop ? 220 : main === "tablet" ? 380 : 437,
        padding: 7,
        borderRadius: desktop ? 14 : 30,
        background: "#19171c",
        // The device's edge stays visible on a dark page.
        boxShadow: "0 0 0 1px var(--ko-border)",
      }}
    >
      <div
        data-mockup="placeholder"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          blockSize: "100%",
          borderRadius: desktop ? 8 : 24,
          background: palette?.page ?? "var(--ko-sunken)",
          color: palette?.muted ?? MUTED,
          fontSize: 14,
          textAlign: "center",
          padding: 16,
          boxSizing: "border-box",
        }}
      >
        {m["design.sheet.notDrawn"]()}
      </div>
    </figure>
  );
}

const linesOf = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

/** One row's editor: a text area per list (one item per line), or one per support for the notes. */
function RowEditor({
  field,
  brief,
  label,
  onSave,
  onClose,
  m,
}: {
  field: SheetField;
  brief: Brief;
  label: string;
  onSave(patch: SheetPatch): Promise<SheetSaveResult>;
  onClose(): void;
  m: Messages;
}) {
  const id = useId();
  const supports = noteSupports(brief);
  const listOf = (): readonly string[] =>
    field === "components"
      ? brief.components.map((component) => component.name)
      : field === "data"
        ? brief.data.fields
        : field === "notes"
          ? []
          : brief[field];
  const [text, setText] = useState(() => listOf().join("\n"));
  const [notes, setNotes] = useState<Partial<Record<SupportId, string>>>(() =>
    Object.fromEntries(brief.notes.map((note) => [note.support, note.text])),
  );
  const [state, setState] = useState<"idle" | "saving" | Exclude<SheetSaveResult, "saved">>("idle");
  const first = useRef<HTMLTextAreaElement>(null);
  useEffect(() => first.current?.focus(), []);
  const submit = async () => {
    setState("saving");
    const patch: SheetPatch =
      field === "notes"
        ? {
            notes: Object.fromEntries(
              supports.map((support) => [support, (notes[support] ?? "").trim()]),
            ),
          }
        : { [field]: linesOf(text) };
    const result = await onSave(patch);
    if (result === "saved") onClose();
    else setState(result);
  };
  return (
    <form
      aria-label={label}
      style={{ display: "flex", flexDirection: "column", gap: 8 }}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      {field === "notes" ? (
        supports.map((support, index) => (
          <label key={support} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ color: MUTED }}>{supportName(m, support)}</span>
            <textarea
              ref={index === 0 ? first : undefined}
              rows={2}
              maxLength={1000}
              value={notes[support] ?? ""}
              onChange={(event) => setNotes({ ...notes, [support]: event.target.value })}
              style={INPUT}
            />
          </label>
        ))
      ) : (
        <>
          <textarea
            ref={first}
            aria-label={label}
            aria-describedby={`${id}-hint`}
            rows={Math.min(10, Math.max(3, listOf().length + 1))}
            value={text}
            onChange={(event) => setText(event.target.value)}
            style={INPUT}
          />
          <span id={`${id}-hint`} style={{ color: MUTED, fontSize: 13 }}>
            {m["design.sheet.editHint"]()}
          </span>
        </>
      )}
      {state === "conflict" || state === "failed" || state === "locked" ? (
        <p role="alert" style={{ margin: 0, color: "var(--ko-red-text)", fontSize: 13 }}>
          {m[`design.sheet.${state}`]()}
        </p>
      ) : null}
      <div style={{ ...ROW, justifyContent: "flex-end" }}>
        <Button size="sm" variant="quiet" onClick={onClose}>
          {m["design.sheet.cancel"]()}
        </Button>
        <Button size="sm" type="submit" disabled={state === "saving"}>
          {state === "saving" ? m["design.sheet.saving"]() : m["design.sheet.save"]()}
        </Button>
      </div>
    </form>
  );
}

/**
 * A row's value: plain text, or for the team a button that opens the row's editor in place. Its name starts with
 * "Modifier « États à coder » :", hidden, then the value it shows, so what is seen is part of what is heard.
 */
function RowValue({
  label,
  value,
  editable,
  onEdit,
  m,
}: {
  label: string;
  value: ReactNode;
  editable: boolean;
  onEdit(): void;
  m: Messages;
}) {
  const [hover, setHover] = useState(false);
  if (!editable) return <>{value}</>;
  return (
    <button
      type="button"
      onClick={onEdit}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      style={{ ...VALUE_BUTTON, background: hover ? "var(--ko-hover)" : "transparent" }}
    >
      <span style={{ flex: 1, minInlineSize: 0 }}>
        <span className="ko-visually-hidden">{m["design.sheet.editRow"]({ label })} </span>
        {value}
      </span>
      <Icon
        name="edit"
        size={16}
        style={{ flex: "none", marginBlockStart: 2, color: MUTED, opacity: hover ? 1 : 0 }}
      />
    </button>
  );
}

/**
 * A screen's sheet (board FinDesignFiche, KO-709): `S-04 · Réserver · prévu pour v0.1.0` with its state, the title
 * and purpose, the mockup on the main support (not drawn until sprint 8) and what the coding agent receives, then the
 * command that pulls it. The team edits the components, texts, states, data and per-support notes in place.
 */
export function ScreenSheetPage({
  screen,
  read,
  failed,
  missing,
  onRetry,
  client,
  onSave,
  onOpenMockups,
  m,
}: {
  screen: string;
  read: Brief | undefined;
  failed: boolean;
  /** The screen does not exist, or no longer does. */
  missing: boolean;
  onRetry(): void;
  /** The client's first name: "Chez Marie". */
  client: string;
  onSave(patch: SheetPatch): Promise<SheetSaveResult>;
  /** Opens the screen in the Mockups app (the "open in Mockups" button, KO-801); absent where the desktop has no Mockups. */
  onOpenMockups?: () => void;
  m: Messages;
}) {
  const [editing, setEditing] = useState<SheetField>();
  const { ref: receives, narrow } = useNarrow(STACK_BELOW);
  if (!read) {
    return (
      <div style={PAGE}>
        {missing ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <h1 style={H1}>{screen}</h1>
            <p style={LEAD}>{m["design.sheet.unknown"]()}</p>
          </div>
        ) : failed ? (
          <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span>{m["design.load.failed"]()}</span>
            <Button onClick={onRetry}>{m["design.load.retry"]()}</Button>
          </div>
        ) : (
          <SkeletonList label={m["design.load.loading"]()} />
        )}
      </div>
    );
  }
  const brief = read;
  const editable = brief.canWrite && !brief.screen.locked;
  const state = screenState(m, brief.screen.state, client);
  const tone =
    brief.screen.state === "with_client"
      ? "info"
      : brief.screen.state === "validated"
        ? "new"
        : brief.screen.state === "to_review"
          ? "changed"
          : "neutral";
  const none = <span style={{ color: MUTED }}>{m["design.sheet.none"]()}</span>;
  const notes = brief.notes.map((note) =>
    m["design.sheet.note"]({ support: supportName(m, note.support), text: note.text }),
  );
  const rows: { id: string; label: string; field?: SheetField; value: ReactNode }[] = [
    { id: "mockup", label: m["design.sheet.rowMockup"](), value: mockupLine(m, brief, client) },
    {
      id: "components",
      label: m["design.sheet.rowComponents"](),
      field: "components",
      value:
        brief.components.length > 0
          ? sentenceList(brief.components.map((component) => component.name))
          : none,
    },
    {
      id: "texts",
      label: m["design.sheet.rowTexts"](),
      field: "texts",
      value: textsLine(m, brief.texts) ?? none,
    },
    {
      id: "states",
      label: m["design.sheet.rowStates"](),
      field: "states",
      value: brief.states.length > 0 ? sentenceList(brief.states) : none,
    },
    {
      id: "data",
      label: m["design.sheet.rowData"](),
      field: "data",
      value: dataValue(m, brief, none),
    },
    // Only where the Technical module gives the operations the screen calls (KO-1311).
    ...(brief.operations.length > 0
      ? [
          {
            id: "operations",
            label: m["design.sheet.rowOperations"](),
            value: operationsValue(brief),
          },
        ]
      : []),
    {
      id: "features",
      label: m["design.sheet.rowFeatures"](),
      value: featuresLine(m, brief) ?? none,
    },
    {
      id: "notes",
      label: m["design.sheet.rowNotes"](),
      field: "notes",
      value: notes.length > 0 ? notes.join(" ") : none,
    },
  ];
  return (
    <div style={{ ...PAGE, gap: 0 }}>
      <div style={{ ...ROW, gap: 12, minBlockSize: 26 }}>
        <span style={{ fontFamily: MONO, fontSize: 14, color: MUTED }}>{brief.screen.id}</span>
        <span style={{ fontSize: 14, color: MUTED }}>{sheetLine(m, brief)}</span>
        <Badge tone={tone}>{state.label}</Badge>
      </div>
      <h1 style={{ ...H1, fontSize: 30, marginBlockStart: 6 }}>{brief.screen.title}</h1>
      {brief.screen.purpose ? (
        <p style={{ ...LEAD, fontSize: 16, marginBlockStart: 6 }}>{brief.screen.purpose}</p>
      ) : null}
      <div style={{ ...COLUMNS, marginBlockStart: 16 }}>
        <MockupFrame brief={brief} m={m} />
        <section ref={receives} aria-labelledby="design-sheet-receives" style={RECEIVES}>
          <h2 id="design-sheet-receives" style={{ ...H2, marginBlockStart: 2 }}>
            {m["design.sheet.receives"]()}
          </h2>
          <table
            aria-label={m["design.sheet.table"]({ id: brief.screen.id })}
            style={{ ...TABLE, marginBlockStart: 13 }}
          >
            <tbody>
              {rows.map((row, index) => {
                const border =
                  index === 0 ? {} : { borderBlockStart: "1px solid var(--ko-border)" };
                // On a phone, each row's name stands above its value.
                const stacked: CSSProperties = narrow
                  ? { display: "block", inlineSize: "auto" }
                  : {};
                return (
                  <tr key={row.id} data-row={row.id}>
                    <th
                      scope="row"
                      style={{
                        ...LABEL,
                        ...border,
                        ...stacked,
                        ...(narrow ? { paddingBlockEnd: 2 } : {}),
                      }}
                    >
                      {row.label}
                    </th>
                    <td
                      style={{
                        ...CELL,
                        ...stacked,
                        ...(narrow ? { paddingBlockStart: 0 } : border),
                      }}
                    >
                      {row.field && editing === row.field ? (
                        <RowEditor
                          field={row.field}
                          brief={brief}
                          label={row.label}
                          onSave={onSave}
                          onClose={() => setEditing(undefined)}
                          m={m}
                        />
                      ) : (
                        <RowValue
                          label={row.label}
                          value={row.value}
                          editable={editable && row.field !== undefined}
                          onEdit={() => setEditing(row.field)}
                          m={m}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div style={{ ...ROW, gap: 10, marginBlockStart: 12 }}>
            <code style={COMMAND}>{brief.command}</code>
            <span style={{ color: MUTED, fontSize: 14 }}>{m["design.sheet.pullBy"]()}</span>
          </div>
          {/* `Ouvrir dans Maquettes` (KO-801): shown where the person's desktop holds the Mockups app. */}
          <div style={{ ...ROW, gap: 8, minBlockSize: 40, marginBlockStart: 12 }}>
            {onOpenMockups ? (
              <Button variant="primary" onClick={onOpenMockups}>
                {m["design.sheet.openMockups"]()}
              </Button>
            ) : null}
            <p style={{ ...LEAD, fontSize: 14 }}>
              {capitalized(m["design.sheet.drift"]({ px: brief.driftLimit }))}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
