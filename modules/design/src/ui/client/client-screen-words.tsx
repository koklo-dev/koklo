import type { Formatter } from "@koklo/kit";
import { useModuleHost } from "@koklo/shell";
import {
  Button,
  type FrameGeometry,
  type KeyedElement,
  keyedElementsOf,
  MockupProbe,
  type MockupSupport,
  useFormat,
} from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import type { Messages } from "./parts.ts";

/**
 * What `mockups.comments` gives (KO-809): the words she pinned on a screen and the team's answers, called by its id as
 * `mockups.clientScreen` is (the Design does not depend on the Mockups module).
 */
export interface ClientWordsRead {
  readonly revision: number | null;
  readonly threads: readonly ClientThread[];
  readonly canPin: boolean;
}

interface Said {
  readonly id: string;
  readonly text: string;
  readonly at: string;
  readonly author: string | null;
  readonly mine: boolean;
}

export interface ClientThread extends Said {
  readonly number: number;
  readonly revision: number;
  readonly support: MockupSupport;
  readonly element: string | null;
  readonly point: { readonly x: number; readonly y: number } | null;
  readonly current: boolean;
  readonly resolved: { readonly at: string; readonly by: string | null } | null;
  readonly replies: readonly Said[];
}

/** Where she touched: an element of the page (its `data-k`), or a point where no element is, in the page's px. */
export type WordPlace =
  | { readonly element: string; readonly x: number; readonly y: number }
  | { readonly point: { readonly x: number; readonly y: number } };

/** Her words on a screen, read with `mockups.comments`, again when something changed (an answer came). */
export function useClientWords(screenId: string): {
  words: ClientWordsRead | null;
  reload(): Promise<void>;
} {
  const { projectId, call, onChanged } = useModuleHost();
  const [words, setWords] = useState<ClientWordsRead | null>(null);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    return call<ClientWordsRead>("mockups.comments", { projectId, screenId }).then(
      (read) => {
        if (mine === latest.current) setWords(read);
      },
      () => undefined,
    );
  }, [call, projectId, screenId]);
  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => onChanged?.(() => void reload()), [onChanged, reload]);
  return { words, reload };
}

const dayOf = (date: string) =>
  Date.UTC(...(date.split("-").map(Number) as [number, number, number]));

/** "ce matin", "cet après-midi", "ce soir" the same day, "hier", else the date, in her time zone. */
export function wordWhen(m: Messages, iso: string, format: Formatter, now: number): string {
  const days = Math.round(
    (dayOf(format.calendarDateOf(new Date(now))) - dayOf(format.calendarDateOf(iso))) / 86_400_000,
  );
  if (days === 1) return m["design.clientScreen.whenYesterday"]();
  if (days !== 0) {
    return m["design.clientScreen.whenOn"]({
      date: format.date(iso, { day: "numeric", month: "short" }).replace(/\.$/, ""),
    });
  }
  const hour = Number(format.time(iso, { hour: "numeric", hourCycle: "h23" }).replace(/\D/g, ""));
  if (hour < 12) return m["design.clientScreen.whenMorning"]();
  return hour < 18
    ? m["design.clientScreen.whenAfternoon"]()
    : m["design.clientScreen.whenEvening"]();
}

const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] || null;

/** The pin's blue (board FinMaquettesAvis): the same numbered dot the team sees. */
const PIN_BLUE = "#0e7490";
const PIN_GREY = "#4b5563";
const PIN = 24;
/** How far around an element a press still finds it, in screen px. */
const SLACK = 4;
/** An element this much of the page or more is a container: a touch on it is a point. */
const CONTAINER_SHARE = 0.4;
const POPOVER_WIDTH = 244;
/** About how tall "Votre mot" stands, to keep it above a spot at the page's foot. */
const POPOVER_HEIGHT = 210;

/** The nearest box around the layer that clips what overflows it (the window's content), in screen px. */
function clipOf(element: HTMLElement | null): { left: number; right: number } {
  const viewport = typeof window === "undefined" ? 1440 : window.innerWidth;
  for (let at = element?.parentElement ?? null; at; at = at.parentElement) {
    const style = getComputedStyle(at);
    if (style.overflowX !== "visible" || style.overflowY !== "visible") {
      const rect = at.getBoundingClientRect();
      return { left: Math.max(0, rect.left), right: Math.min(viewport, rect.right) };
    }
  }
  return { left: 0, right: viewport };
}

/**
 * The elements she may touch, the smallest first: every element with a `data-k` but a whole block of the page, or a
 * block holding other elements (the days, the hours: a touch between them is a point).
 */
function candidatesOf(elements: readonly KeyedElement[], page: FrameGeometry["page"]) {
  const area = page.width * page.height;
  const inside = (outer: KeyedElement, inner: KeyedElement) =>
    outer !== inner &&
    inner.box.x >= outer.box.x &&
    inner.box.y >= outer.box.y &&
    inner.box.x + inner.box.width <= outer.box.x + outer.box.width &&
    inner.box.y + inner.box.height <= outer.box.y + outer.box.height;
  return elements
    .filter((element) => element.box.width * element.box.height < area * CONTAINER_SHARE)
    .filter((element) => !elements.some((other) => inside(element, other)))
    .sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);
}

/** Where a word on an element is pinned: the element, its pin at its top right corner. */
const cornerOf = (element: KeyedElement) => ({
  x: element.box.x + element.box.width,
  y: element.box.y,
});
const placeOn = (element: KeyedElement): WordPlace => ({
  element: element.key,
  ...cornerOf(element),
});

/** The pin's centre on the page, in its px: the element's top right corner, or her point; null when gone. */
function spotOf(
  thread: Pick<ClientThread, "element" | "point">,
  elements: readonly KeyedElement[],
): { x: number; y: number } | null {
  if (thread.element) {
    const box = elements.find((element) => element.key === thread.element)?.box;
    return box ? { x: box.x + box.width, y: box.y } : null;
  }
  return thread.point;
}

const POPOVER: CSSProperties = {
  position: "absolute",
  zIndex: 2,
  boxSizing: "border-box",
  inlineSize: POPOVER_WIDTH,
  padding: 12,
  borderRadius: 14,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  border: "1px solid var(--ko-border)",
  boxShadow: "0 12px 32px rgb(20 16 40 / 18%)",
  display: "flex",
  flexDirection: "column",
  gap: 10,
  textAlign: "start",
};

const SMALL: CSSProperties = { margin: 0, fontSize: 14, lineHeight: "20px" };
const MUTED: CSSProperties = { color: "var(--ko-muted)" };

/** Her word and the team's answers, as she reads them: "Léa · ce matin" then the words. */
function ThreadWords({ thread, m }: { thread: ClientThread; m: Messages }) {
  const format = useFormat();
  const now = Date.now();
  return (
    <>
      <p dir="auto" style={{ ...SMALL, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
        {thread.text}
      </p>
      {thread.replies.map((reply) => (
        <div key={reply.id} style={{ display: "grid", gap: 2 }}>
          <p style={{ ...SMALL, fontSize: 13 }}>
            <b style={{ fontWeight: 600 }}>{firstName(reply.author) ?? ""}</b>
            <span style={MUTED}>
              {reply.author ? " · " : ""}
              {wordWhen(m, reply.at, format, now)}
            </span>
          </p>
          <p dir="auto" style={{ ...SMALL, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {reply.text}
          </p>
        </div>
      ))}
      {thread.resolved ? (
        <p style={{ ...SMALL, ...MUTED, fontSize: 13 }}>
          {m["design.clientScreen.wordResolved"]()}
        </p>
      ) : null}
    </>
  );
}

/** "Votre mot" next to the spot she touched: Envoyer, Annuler (Escape too). */
function WordField({
  onSend,
  onCancel,
  m,
}: {
  onSend(text: string): Promise<void>;
  onCancel(): void;
  m: Messages;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const send = async () => {
    if (busy || text.trim() === "") return;
    setBusy(true);
    setFailed(false);
    try {
      await onSend(text);
    } catch {
      setBusy(false);
      setFailed(true);
    }
  };
  return (
    <>
      <textarea
        // biome-ignore lint/a11y/noAutofocus: the field opens where she touched, to write her word at once.
        autoFocus
        value={text}
        rows={3}
        maxLength={2000}
        placeholder={m["design.clientScreen.word"]()}
        aria-label={m["design.clientScreen.word"]()}
        readOnly={busy}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            onCancel();
          }
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void send();
        }}
        style={{
          boxSizing: "border-box",
          inlineSize: "100%",
          resize: "none",
          padding: "8px 10px",
          border: "1px solid var(--ko-border-strong)",
          borderRadius: 10,
          background: "var(--ko-raised)",
          color: "var(--ko-text)",
          font: "inherit",
          fontSize: 14,
          lineHeight: "20px",
        }}
      />
      {failed ? (
        <p role="alert" style={{ ...SMALL, fontSize: 13, color: "var(--ko-danger-text)" }}>
          {m["design.clientScreen.wordFailed"]()}
        </p>
      ) : null}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <Button size="sm" variant="quiet" onClick={onCancel} disabled={busy}>
          {m["design.clientScreen.wordCancel"]()}
        </Button>
        <Button
          size="sm"
          variant="primary"
          aria-busy={busy || undefined}
          disabled={text.trim() === ""}
          onClick={() => void send()}
        >
          {m["design.clientScreen.wordSend"]()}
        </Button>
      </div>
    </>
  );
}

type Open =
  | { readonly kind: "new"; readonly place: WordPlace; readonly x: number; readonly y: number }
  | { readonly kind: "pin"; readonly id: string }
  | null;

/**
 * Her words over one support's frame (KO-809, board FinMarieEcran): the frame runs no script and has an opaque origin,
 * so a layer of the window lies over its page. Each element with a `data-k` that is not a whole block of the page gets
 * a hit area, laid where the hidden measuring copy of the same document puts it (`MockupProbe`, as the team's canvas);
 * a touch elsewhere is a point. Either opens "Votre mot" next to the spot; sent, the word stays as a numbered pin. A pin
 * opens her word and the team's answers. While the screen no longer waits for her, only the pins show.
 */
export function WordsLayer({
  html,
  support,
  geometry,
  scale,
  threads,
  canPin,
  supportLabel,
  onPin,
  m,
}: {
  html: string;
  support: MockupSupport;
  geometry: FrameGeometry;
  scale: number;
  threads: readonly ClientThread[];
  canPin: boolean;
  /** `Sur téléphone`, for the names of the hit areas. */
  supportLabel: string;
  /** Sends her word; resolves with its number. */
  onPin(place: WordPlace, text: string): Promise<void>;
  m: Messages;
}) {
  const [elements, setElements] = useState<readonly KeyedElement[]>([]);
  const [open, setOpen] = useState<Open>(null);
  const pageTop = geometry.edge + (geometry.bar ? geometry.bar.height + geometry.bar.line : 0);
  const page = {
    left: geometry.edge * scale,
    top: pageTop * scale,
    width: geometry.page.width * scale,
    height: geometry.page.height * scale,
  };
  // The elements she may touch, the smallest first: a press finds the innermost.
  const targets = candidatesOf(elements, geometry.page);
  const pins = threads.flatMap((thread) => {
    if (!thread.current || thread.support !== support) return [];
    const spot = spotOf(thread, elements);
    return spot ? [{ thread, spot }] : [];
  });
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  const layer = useRef<HTMLDivElement>(null);
  /**
   * Where the popover stands, in the layer's px: beside the spot, on the side the window has room for (right, else
   * left, else under it, held inside the window), and above the spot near the page's foot.
   */
  const popoverAt = (x: number, y: number): CSSProperties => {
    const rect = layer.current?.getBoundingClientRect();
    const bounds = clipOf(layer.current);
    const origin = rect?.left ?? 0;
    const width = Math.min(POPOVER_WIDTH, bounds.right - bounds.left - 16);
    const at = x * scale;
    const screenX = origin + at;
    let left: number;
    if (bounds.right - (screenX + 18) >= width + 8) left = at + 18;
    else if (screenX - 18 - bounds.left >= width + 8) left = at - 18 - width;
    else {
      const low = bounds.left + 8 - origin;
      const high = bounds.right - 8 - width - origin;
      left = Math.min(Math.max(at - width / 2, low), high);
    }
    const top = Math.max(0, Math.min(y * scale - 16, page.height - POPOVER_HEIGHT));
    return { insetInlineStart: left, insetBlockStart: top, inlineSize: width };
  };
  const opened = open?.kind === "pin" ? pins.find((pin) => pin.thread.id === open.id) : undefined;
  return (
    <>
      <MockupProbe
        html={html}
        geometry={geometry}
        title={m["design.clientScreen.wordPlaces"]({ support: supportLabel })}
        onReady={(document) => setElements(document ? keyedElementsOf(document) : [])}
      />
      <div
        ref={layer}
        data-words={support}
        style={{
          position: "absolute",
          insetInlineStart: page.left,
          insetBlockStart: page.top,
          inlineSize: page.width,
          blockSize: page.height,
          pointerEvents: "none",
        }}
      >
        {canPin ? (
          <button
            type="button"
            data-word-layer=""
            aria-label={m["design.clientScreen.wordPlaces"]({ support: supportLabel })}
            aria-haspopup="dialog"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              // From the keyboard, the first element of the page; with a pointer, what is under it.
              const x = event.detail === 0 ? null : (event.clientX - rect.left) / scale;
              const y = event.detail === 0 ? null : (event.clientY - rect.top) / scale;
              const element =
                x === null || y === null
                  ? (targets[0] ?? null)
                  : (targets.find(
                      (target) =>
                        x >= target.box.x - SLACK / scale &&
                        x <= target.box.x + target.box.width + SLACK / scale &&
                        y >= target.box.y - SLACK / scale &&
                        y <= target.box.y + target.box.height + SLACK / scale,
                    ) ?? null);
              if (element) {
                setOpen({ kind: "new", place: placeOn(element), ...cornerOf(element) });
                return;
              }
              const point = {
                x: Math.round(x ?? geometry.page.width / 2),
                y: Math.round(y ?? geometry.page.height / 2),
              };
              setOpen({ kind: "new", place: { point }, x: point.x, y: point.y });
            }}
            style={{
              position: "absolute",
              inset: 0,
              padding: 0,
              border: 0,
              borderRadius: 4,
              background: "transparent",
              pointerEvents: "auto",
              cursor: "crosshair",
            }}
          />
        ) : null}
        {pins.map(({ thread, spot }) => (
          <button
            key={thread.id}
            type="button"
            data-pin={thread.number}
            aria-expanded={open?.kind === "pin" && open.id === thread.id}
            aria-label={m["design.clientScreen.pinLabel"]({ number: thread.number })}
            onClick={(event) => {
              event.stopPropagation();
              setOpen((before) =>
                before?.kind === "pin" && before.id === thread.id
                  ? null
                  : { kind: "pin", id: thread.id },
              );
            }}
            style={{
              position: "absolute",
              insetInlineStart: spot.x * scale - PIN / 2 - 2,
              insetBlockStart: Math.max(0, spot.y * scale - PIN / 2),
              boxSizing: "border-box",
              display: "grid",
              placeItems: "center",
              inlineSize: PIN,
              blockSize: PIN,
              padding: 0,
              border: "2px solid #fff",
              borderRadius: PIN / 2,
              background: thread.resolved ? PIN_GREY : PIN_BLUE,
              color: "#fff",
              font: "inherit",
              fontSize: 11,
              fontWeight: 600,
              lineHeight: 1,
              boxShadow: "0 1px 3px rgb(0 0 0 / 20%)",
              pointerEvents: "auto",
              cursor: "pointer",
            }}
          >
            {thread.number}
          </button>
        ))}
        {open?.kind === "new" ? (
          <span
            aria-hidden="true"
            data-pin-new=""
            style={{
              position: "absolute",
              insetInlineStart: open.x * scale - PIN / 2 - 2,
              insetBlockStart: Math.max(0, open.y * scale - PIN / 2),
              boxSizing: "border-box",
              inlineSize: PIN,
              blockSize: PIN,
              border: `3px solid ${PIN_BLUE}`,
              borderRadius: PIN / 2,
              background: "#fff",
              boxShadow: "0 1px 3px rgb(0 0 0 / 20%)",
            }}
          />
        ) : null}
        {open?.kind === "new" ? (
          <section
            aria-label={m["design.clientScreen.word"]()}
            style={{
              ...POPOVER,
              ...popoverAt(open.x, open.y),
              pointerEvents: "auto",
              cursor: "auto",
            }}
          >
            <label style={{ display: "grid", gap: 4, fontSize: 13, ...MUTED }}>
              {m["design.clientScreen.wordWhere"]()}
              <select
                value={"element" in open.place ? open.place.element : ""}
                onChange={(event) => {
                  const element = targets.find((target) => target.key === event.target.value);
                  if (element)
                    setOpen({ kind: "new", place: placeOn(element), ...cornerOf(element) });
                }}
                style={{
                  blockSize: 32,
                  paddingInline: 8,
                  border: "1px solid var(--ko-border-strong)",
                  borderRadius: 8,
                  background: "var(--ko-raised)",
                  color: "var(--ko-text)",
                  font: "inherit",
                  fontSize: 14,
                }}
              >
                {"point" in open.place ? (
                  <option value="">{m["design.clientScreen.wordHere"]()}</option>
                ) : null}
                {elements
                  .filter((element) => targets.includes(element))
                  .map((element) => (
                    <option key={element.key} value={element.key}>
                      {element.label || element.key}
                    </option>
                  ))}
              </select>
            </label>
            <WordField
              onCancel={() => setOpen(null)}
              onSend={async (text) => {
                await onPin(open.place, text);
                setOpen(null);
              }}
              m={m}
            />
          </section>
        ) : null}
        {opened ? (
          <section
            aria-label={m["design.clientScreen.wordPoint"]({ number: opened.thread.number })}
            style={{
              ...POPOVER,
              ...popoverAt(opened.spot.x, opened.spot.y),
              pointerEvents: "auto",
              cursor: "auto",
            }}
          >
            <p style={{ ...SMALL, fontWeight: 600 }}>
              {m["design.clientScreen.wordPoint"]({ number: opened.thread.number })}
            </p>
            <ThreadWords thread={opened.thread} m={m} />
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <Button size="sm" variant="quiet" onClick={() => setOpen(null)}>
                {m["design.clientScreen.wordClose"]()}
              </Button>
            </div>
          </section>
        ) : null}
      </div>
    </>
  );
}

/**
 * Her words to the team under the supports (KO-809): each with its number and the team's answers under it, those on
 * an earlier version after, `Sur une version précédente`. Nothing while she has left no word.
 */
export function WordsList({ threads, m }: { threads: readonly ClientThread[]; m: Messages }) {
  if (threads.length === 0) return null;
  const current = threads.filter((thread) => thread.current);
  const previous = threads.filter((thread) => !thread.current);
  const item = (thread: ClientThread) => (
    <li key={thread.id} data-word={thread.number} style={{ display: "flex", gap: 10 }}>
      <span
        aria-hidden="true"
        style={{
          flex: "none",
          display: "grid",
          placeItems: "center",
          inlineSize: PIN,
          blockSize: PIN,
          borderRadius: PIN / 2,
          background: thread.resolved ? PIN_GREY : PIN_BLUE,
          color: "#fff",
          fontSize: 11,
          fontWeight: 600,
        }}
      >
        {thread.number}
      </span>
      <div style={{ display: "grid", gap: 6, minInlineSize: 0 }}>
        <span className="ko-visually-hidden">
          {m["design.clientScreen.wordPoint"]({ number: thread.number })}
        </span>
        <ThreadWords thread={thread} m={m} />
      </div>
    </li>
  );
  const LIST: CSSProperties = {
    display: "grid",
    gap: 14,
    margin: 0,
    padding: 0,
    listStyle: "none",
    maxInlineSize: 560,
  };
  return (
    <section aria-label={m["design.clientScreen.words"]()} style={{ marginBlockStart: 24 }}>
      <h2 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 600 }}>
        {m["design.clientScreen.words"]()}
      </h2>
      {current.length > 0 ? <ul style={LIST}>{current.map(item)}</ul> : null}
      {previous.length > 0 ? (
        <>
          <h3 style={{ margin: "18px 0 10px", fontSize: 13, fontWeight: 600, ...MUTED }}>
            {m["design.clientScreen.wordPrevious"]()}
          </h3>
          <ul style={LIST}>{previous.map(item)}</ul>
        </>
      ) : null}
    </section>
  );
}
