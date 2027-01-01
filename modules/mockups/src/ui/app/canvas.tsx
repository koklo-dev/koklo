import {
  Badge,
  type BadgeTone,
  Button,
  type FrameGeometry,
  fitOn,
  frameGeometry,
  MockupFrame,
  roomOn,
  Segmented,
} from "@koklo/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { MockupScreen, MockupScreenState, SupportId } from "../../domain/screens.ts";
import type { MockupRead } from "../../operations/mockup.ts";
import type { ScreensRead } from "../../operations/screens.ts";
import type { Box, GotoLink, KeyedElement } from "../render/layout.ts";
import { skeletonDocument } from "../render/skeleton.ts";
import { CANVAS_GROUND, MONO } from "./styles.ts";
import { clientWord, type Messages, stateChip, stateWord, supportName } from "./words.ts";

const TONES: Record<MockupScreenState, BadgeTone> = {
  to_draw: "neutral",
  // Board FinMaquettesEnCours: "L’agent dessine" is as grey as "À dessiner".
  drawing: "neutral",
  to_review: "changed",
  with_client: "info",
  validated: "new",
};

/**
 * The screens in the screen's bar, for a window too narrow for its sidebar (below 620 px the window gives the sidebar's
 * content entries up, rule "one window, one block"): a plain select, grouped by journey.
 */
export function ScreenPicker({
  data,
  selected,
  onOpen,
  m,
}: {
  data: ScreensRead;
  selected: string;
  onOpen(id: string): void;
  m: Messages;
}) {
  const client = clientWord(m, data.client);
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 8, inlineSize: "100%" }}>
      <span style={{ fontSize: 14, color: "var(--ko-muted)" }}>{m["mockups.picker.label"]()}</span>
      <select
        value={selected}
        onChange={(event) => onOpen(event.target.value)}
        style={{
          flex: 1,
          minInlineSize: 0,
          blockSize: 36,
          paddingInline: 10,
          border: "1px solid var(--ko-border-strong)",
          borderRadius: 10,
          background: "var(--ko-raised)",
          color: "var(--ko-text)",
          font: "inherit",
          fontSize: 14,
        }}
      >
        {data.journeys.map((journey) => (
          <optgroup
            key={journey.id ?? "loose"}
            label={journey.title ?? m["mockups.sidebar.loose"]()}
          >
            {journey.screens.map((screen) => (
              <option key={screen.id} value={screen.id}>
                {m["mockups.picker.option"]({
                  id: screen.id,
                  title: screen.title,
                  state: stateWord(m, screen.state, client),
                })}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

/**
 * The screen's bar (board FinMaquettesADessiner): `S-06`, its title, where it stands, the supports kept (the main one
 * first) and "Jouer", which plays the journey on the canvas (KO-806) and reads "Quitter" while it plays; Escape leaves
 * too.
 */
export function ScreenBar({
  screen,
  client,
  supports,
  support,
  onSupport,
  playing,
  onPlay,
  picker,
  koklo = false,
  m,
}: {
  screen: MockupScreen;
  client: string;
  supports: readonly SupportId[];
  support: SupportId;
  onSupport(id: SupportId): void;
  playing: boolean;
  onPlay(playing: boolean): void;
  /** The screens, when the sidebar is not there to pick them. */
  picker: ReactNode;
  /** Koklo draws the screen (KO-805): the chip says "Koklo dessine" instead of "L'agent dessine". */
  koklo?: boolean;
  m: Messages;
}) {
  useEffect(() => {
    if (!playing) return;
    const leave = (event: KeyboardEvent) => {
      if (event.key === "Escape") onPlay(false);
    };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [playing, onPlay]);
  return (
    <div
      style={{
        boxSizing: "border-box",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        columnGap: 12,
        rowGap: 10,
        flex: "0 0 auto",
        minBlockSize: 61,
        padding: "12px 26px 12px 21px",
        borderBlockEnd: "1px solid var(--ko-border)",
      }}
    >
      {picker}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          minInlineSize: 0,
          flex: "1 1 auto",
        }}
      >
        <span style={{ ...MONO, flex: "none" }}>{screen.id}</span>
        <h1
          style={{
            margin: 0,
            minInlineSize: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontSize: 17,
            fontWeight: 600,
          }}
        >
          {screen.title}
        </h1>
        <Badge tone={TONES[screen.state]} style={{ flex: "none", borderRadius: 8, blockSize: 26 }}>
          {koklo && screen.state === "drawing"
            ? m["mockups.chip.koklo"]()
            : stateChip(m, screen.state, client)}
        </Badge>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 18, flex: "none" }}>
        {supports.length > 1 ? (
          <Segmented
            label={m["mockups.support.label"]()}
            className="ko-segmented--bar"
            options={supports.map((id) => ({ value: id, label: supportName(m, id) }))}
            value={support}
            onValueChange={(value) => onSupport(value as SupportId)}
          />
        ) : null}
        <Button
          variant="quiet"
          icon={playing ? "close" : "play_arrow"}
          data-playing={playing || undefined}
          onClick={() => onPlay(!playing)}
          style={{ blockSize: 36, paddingInline: 8, gap: 6, fontWeight: 500 }}
        >
          {playing ? m["mockups.play.quit"]() : m["mockups.play.label"]()}
        </Button>
      </div>
    </div>
  );
}

/** Each support's empty frame, in its own px: a phone as the boards draw it, a laptop's page, a tablet. */
const FRAMES: Record<SupportId, { width: number; height: number; radius: number }> = {
  phone: { width: 390, height: 808, radius: 52 },
  desktop: { width: 1280, height: 800, radius: 18 },
  tablet: { width: 768, height: 1024, radius: 36 },
};

/** The canvas of board FinMaquettesADessiner, between the screen's bar, the sidebar and the pane. */
const BOARD_CANVAS = { width: 821, height: 597 };

/** The room kept around an empty frame on the canvas, in all (18 px above, 19 below on the board). */
const ROOM = 37;

/** The canvas's grid: a dot every 18 px, set from the frame's corner as the board sets it. */
const GRID = 18;
const mod = (value: number) => ((value % GRID) + GRID) % GRID;

/** The canvas's size, followed as the window resizes. */
function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number }>();
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, size };
}

/** The screen's mockup as the window read it (`mockups.mockup`): none while the screen is not drawn. */
export type MockupState =
  | { readonly kind: "none" }
  | { readonly kind: "loading" }
  | { readonly kind: "failed"; retry(): void }
  | {
      readonly kind: "read";
      readonly data: NonNullable<MockupRead["mockup"]>;
      /** The changes the client asked on the screen (KO-808), newest first. */
      readonly requests: MockupRead["requests"];
      /** Her validation of the current revision (KO-808). */
      readonly validated: MockupRead["validated"];
    };

const NOT_DRAWN_ON = {
  phone: "mockups.canvas.notDrawnOnPhone",
  desktop: "mockups.canvas.notDrawnOnDesktop",
  tablet: "mockups.canvas.notDrawnOnTablet",
} as const;

/**
 * The dotted canvas with the support's frame, scaled to fit and never cropped (KO-801, KO-802). A drawn support shows
 * its document in the support's frame (the phone's edge, the browser's bar with the page's address), rendered in a
 * sandboxed frame; a screen not drawn, or not yet on this support, shows the empty frame and says so.
 */
export function Canvas({
  screen,
  support,
  width,
  mockup,
  drawing = false,
  koklo = false,
  inline,
  outlines = [],
  play = null,
  select = null,
  pins = null,
  m,
}: {
  screen: MockupScreen;
  support: SupportId;
  /** The width the support's documents are laid out at (the Design's supports). */
  width: number | undefined;
  mockup: MockupState;
  /** An agent draws the screen (KO-804): a support not drawn yet shows the frame with a skeleton. */
  drawing?: boolean;
  /** Koklo is the one drawing (KO-805): the skeleton's frame says so. */
  koklo?: boolean;
  /** Under the bar in a narrow window: the canvas takes a phone's height instead of the window's. */
  inline: boolean;
  /** The elements a line of Koklo's check is about, on this support's page (KO-803): outlined over the frame, each once. */
  outlines?: readonly Box[];
  /** "Jouer" (KO-806): the page's links to lay hit areas on, and what a press on one opens; null when not playing. */
  play?: { readonly links: readonly GotoLink[]; onGo(screen: string): void } | null;
  /** The Retouche tab (KO-807): the page's elements to select, the one selected and its name; null elsewhere. */
  select?: SelectProps | null;
  /** The Avis tab (KO-809): the client's pinned words on this support's page, numbered; null elsewhere. */
  pins?: PinsProps | null;
  m: Messages;
}) {
  const { ref, size } = useSize();
  // Before the first measure (and where nothing measures), the board's canvas.
  const room = size ?? BOARD_CANVAS;
  const document =
    mockup.kind === "read"
      ? mockup.data.documents.find((item) => item.support === support)
      : undefined;
  const drawn = document?.state === "drawn" && document.html !== null ? document.html : null;
  // While the agent draws, what is already pushed shows, else the frame with a skeleton of a page.
  const skeleton = drawn === null && drawing && mockup.kind !== "loading";
  const shown = drawn ?? (skeleton ? skeletonDocument(support) : null);
  const geometry = shown === null ? null : frameGeometry(support, width);
  const box = geometry ?? FRAMES[support];
  const fit = fitOn(room, box, geometry ? roomOn(room.width, support) : ROOM);
  const label = m["mockups.canvas.label"]({ id: screen.id, support: supportName(m, support) });
  let content: ReactNode;
  if (geometry && shown !== null) {
    content = (
      <MockupFrame
        html={shown}
        geometry={geometry}
        scale={fit.scale}
        address={mockup.kind === "read" ? mockup.data.address : null}
        title={
          drawn === null
            ? koklo
              ? m["mockups.canvas.kokloDrawing"]({ id: screen.id })
              : m["mockups.canvas.drawing"]({ id: screen.id })
            : m["mockups.frame.title"]({ id: screen.id, support: supportName(m, support) })
        }
      />
    );
  } else {
    let title: string;
    let hint: ReactNode = null;
    if (mockup.kind === "loading") title = m["mockups.canvas.loading"]();
    else if (mockup.kind === "failed") {
      title = m["mockups.canvas.failed"]();
      hint = <Button onClick={mockup.retry}>{m["mockups.load.retry"]()}</Button>;
    } else if (document?.state === "tooLarge") {
      title = m["mockups.canvas.tooLarge"]();
      hint = m["mockups.canvas.tooLargeHint"]({ size: Math.ceil(document.bytes / 1024) });
    } else if (mockup.kind === "read") {
      title = m[NOT_DRAWN_ON[support]]();
      hint = m["mockups.canvas.notDrawnHint"]();
    } else {
      title = m["mockups.canvas.notDrawn"]();
      hint = m["mockups.canvas.notDrawnHint"]();
    }
    content = (
      <div
        aria-busy={mockup.kind === "loading" || undefined}
        style={{
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          inlineSize: fit.width,
          blockSize: fit.height,
          border: "2px dashed var(--ko-border-strong)",
          borderRadius: Math.round(FRAMES[support].radius * fit.scale),
          padding: 24,
          textAlign: "center",
        }}
      >
        <strong style={{ fontSize: 15, fontWeight: 600, lineHeight: "22px" }}>{title}</strong>
        {hint ? (
          <span
            style={{
              maxInlineSize: 182,
              fontSize: 14,
              lineHeight: "21px",
              color: "var(--ko-muted)",
            }}
          >
            {hint}
          </span>
        ) : null}
      </div>
    );
  }
  return (
    <div
      ref={ref}
      style={{
        ...CANVAS_GROUND,
        backgroundPosition: `${mod(fit.left + 13)}px ${mod(fit.top)}px`,
        position: "relative",
        flex: inline ? "0 0 auto" : "1 1 auto",
        minBlockSize: inline ? 560 : 0,
        overflow: "hidden",
      }}
    >
      <section
        aria-label={label}
        data-support={support}
        data-mockup={drawn !== null ? "drawn" : skeleton ? "drawing" : "placeholder"}
        data-playing={play ? "" : undefined}
        style={{
          position: "absolute",
          insetInlineStart: fit.left,
          insetBlockStart: fit.top,
          inlineSize: fit.width,
          blockSize: fit.height,
        }}
      >
        {content}
        {geometry && drawn !== null
          ? outlines.map((box) => {
              // The page's corner in the frame: inside its edge, under the browser's bar.
              const top =
                geometry.edge + (geometry.bar ? geometry.bar.height + geometry.bar.line : 0);
              return (
                <span
                  key={`${box.x},${box.y},${box.width},${box.height}`}
                  aria-hidden="true"
                  data-outline=""
                  style={{
                    position: "absolute",
                    insetInlineStart: (geometry.edge + box.x) * fit.scale - 3,
                    insetBlockStart: (top + box.y) * fit.scale - 3,
                    inlineSize: box.width * fit.scale + 6,
                    blockSize: box.height * fit.scale + 6,
                    border: "2px solid var(--ko-amber-text)",
                    borderRadius: 6,
                    pointerEvents: "none",
                  }}
                />
              );
            })
          : null}
        {geometry && drawn !== null && play ? (
          <PlayLayer geometry={geometry} scale={fit.scale} play={play} m={m} />
        ) : null}
        {geometry && drawn !== null && !play && select ? (
          <SelectLayer geometry={geometry} scale={fit.scale} select={select} m={m} />
        ) : null}
        {geometry && drawn !== null && !play && pins ? (
          <PinLayer geometry={geometry} scale={fit.scale} pins={pins} m={m} />
        ) : null}
      </section>
    </div>
  );
}

/**
 * "Jouer" over the frame (KO-806). The frame the team sees runs no script and has an opaque origin (`sandbox=""`):
 * a click inside it reaches nobody, and the window can read nothing from it. So while the journey plays, a layer of
 * the window lies over the page and catches every press, and each `data-goto` element gets a hit area of its own,
 * laid where the hidden measuring copy of the same document (KO-803's probe, same size, same fonts) puts it. A press on
 * a hit area opens that screen; a press anywhere else shows the page's links for a moment. The layer also keeps the
 * page from scrolling away from the hit areas, so the page plays from its top.
 */
function PlayLayer({
  geometry,
  scale,
  play,
  m,
}: {
  geometry: FrameGeometry;
  scale: number;
  play: { readonly links: readonly GotoLink[]; onGo(screen: string): void };
  m: Messages;
}) {
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(false), 1200);
    return () => clearTimeout(timer);
  }, [hint]);
  const top = geometry.edge + (geometry.bar ? geometry.bar.height + geometry.bar.line : 0);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the layer only shows the links; each link is a button.
    // biome-ignore lint/a11y/useKeyWithClickEvents: the links are buttons reached with Tab; the layer is for the pointer.
    <div
      data-play-layer=""
      onClick={() => setHint(true)}
      style={{
        position: "absolute",
        insetInlineStart: geometry.edge * scale,
        insetBlockStart: top * scale,
        inlineSize: geometry.page.width * scale,
        blockSize: geometry.page.height * scale,
        overflow: "hidden",
        cursor: "default",
      }}
    >
      <nav aria-label={m["mockups.play.links"]()}>
        {play.links.map((link, index) => (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: the links are the page's, in its order.
            key={index}
            type="button"
            data-goto={link.goto}
            aria-label={m["mockups.play.goto"]({ text: link.text || link.goto, id: link.goto })}
            onClick={(event) => {
              event.stopPropagation();
              play.onGo(link.goto);
            }}
            style={{
              position: "absolute",
              insetInlineStart: link.box.x * scale,
              insetBlockStart: link.box.y * scale,
              inlineSize: link.box.width * scale,
              blockSize: link.box.height * scale,
              padding: 0,
              border: 0,
              borderRadius: 6,
              background: hint ? "rgb(59 130 246 / 14%)" : "transparent",
              outline: hint ? "2px solid var(--ko-ring)" : undefined,
              outlineOffset: 2,
              cursor: "pointer",
            }}
          />
        ))}
      </nav>
    </div>
  );
}

export interface SelectProps {
  readonly elements: readonly KeyedElement[];
  /** The selected element's `data-k`, or null. */
  readonly selected: string | null;
  onSelect(key: string): void;
  /** What the element is called (`Bouton « Continuer vers le paiement »`). */
  nameOf(element: KeyedElement): string;
}

/** The blue of the selected element's outline (board FinMaquettesRetouche), on the mockup's own light page. */
const SELECTED_BLUE = "#2563eb";

/**
 * Selecting an element of the mockup in the Retouche tab (KO-807). As for "Jouer", the frame the team sees runs no
 * script and has an opaque origin, so a layer of the window lies over the page and each element with a `data-k` gets
 * a hit area of its own, laid where the hidden measuring copy puts it (an element inside another comes after it, so a
 * press finds the innermost). The selected element wears the board's blue outline, a white line between it and the
 * element. The hit areas are buttons, reached with Tab, pressed to select.
 */
/** The smallest hit area of the select layer, in screen px: the WCAG 2.2 target size (2.5.8). */
const MIN_TARGET = 24;

/**
 * The hit areas of the select layer, in screen px: each element's box scaled, grown around its centre to at least
 * MIN_TARGET on each side (a line of small text drawn at the canvas's scale is often thinner), the smaller areas last
 * so they are drawn over the larger ones holding them. The blue outline keeps the element's own box.
 */
function hitAreasOf(elements: readonly KeyedElement[], scale: number) {
  return elements
    .map((element) => {
      const width = element.box.width * scale;
      const height = element.box.height * scale;
      const grownWidth = Math.max(width, MIN_TARGET);
      const grownHeight = Math.max(height, MIN_TARGET);
      return {
        element,
        area: {
          x: element.box.x * scale - (grownWidth - width) / 2,
          y: element.box.y * scale - (grownHeight - height) / 2,
          width: grownWidth,
          height: grownHeight,
        },
      };
    })
    .sort((a, b) => b.area.width * b.area.height - a.area.width * a.area.height);
}

function SelectLayer({
  geometry,
  scale,
  select,
  m,
}: {
  geometry: FrameGeometry;
  scale: number;
  select: SelectProps;
  m: Messages;
}) {
  const top = geometry.edge + (geometry.bar ? geometry.bar.height + geometry.bar.line : 0);
  const chosen = select.elements.find((element) => element.key === select.selected);
  return (
    <div
      data-select-layer=""
      style={{
        position: "absolute",
        insetInlineStart: geometry.edge * scale,
        insetBlockStart: top * scale,
        inlineSize: geometry.page.width * scale,
        blockSize: geometry.page.height * scale,
        cursor: "pointer",
      }}
    >
      <nav
        aria-label={m["mockups.retouch.elements"]()}
        style={{ position: "absolute", inset: 0, overflow: "hidden" }}
      >
        {hitAreasOf(select.elements, scale).map(({ element, area }) => (
          <button
            key={element.key}
            type="button"
            data-k={element.key}
            aria-pressed={element.key === select.selected}
            aria-label={m["mockups.retouch.pick"]({ name: select.nameOf(element) })}
            onClick={() => select.onSelect(element.key)}
            style={{
              position: "absolute",
              insetInlineStart: area.x,
              insetBlockStart: area.y,
              inlineSize: area.width,
              blockSize: area.height,
              padding: 0,
              border: 0,
              borderRadius: 4,
              background: "transparent",
              cursor: "pointer",
            }}
          />
        ))}
      </nav>
      {chosen ? (
        <span
          aria-hidden="true"
          data-selected={chosen.key}
          style={{
            position: "absolute",
            insetInlineStart: chosen.box.x * scale - 4,
            insetBlockStart: chosen.box.y * scale - 4,
            inlineSize: chosen.box.width * scale + 8,
            blockSize: chosen.box.height * scale + 8,
            boxSizing: "border-box",
            border: `2px solid ${SELECTED_BLUE}`,
            borderRadius: chosen.radius * scale + 4,
            boxShadow: "inset 0 0 0 2px #fff",
            pointerEvents: "none",
          }}
        />
      ) : null}
    </div>
  );
}

/** A pinned word on the page (KO-809): its number and where its pin stands, in the page's CSS pixels. */
export interface PinSpot {
  readonly id: string;
  readonly number: number;
  /** The pin's centre: an element's top right corner, or the point she touched. */
  readonly x: number;
  readonly y: number;
  /** The start of her word, for the pin's name. */
  readonly text: string;
  readonly resolved: boolean;
  readonly selected: boolean;
}

export interface PinsProps {
  readonly spots: readonly PinSpot[];
  onPin(id: string): void;
}

/** The pin's blue and size (board FinMaquettesAvis): a 22 px dot with a 2 px white ring, its number in white. */
const PIN_BLUE = "#0e7490";
const PIN_GREY = "#4b5563";
const PIN_SIZE = 26;

/**
 * The client's pinned words on the page (KO-809, board FinMaquettesAvis): a numbered blue dot on each, at the top right
 * corner of the element she touched or on the point where no element was; a resolved one is grey. Each pin is a
 * button that selects its thread in the Avis tab. The layer lets every other press through (the page keeps nothing
 * to press: it is a picture of the screen).
 */
function PinLayer({
  geometry,
  scale,
  pins,
  m,
}: {
  geometry: FrameGeometry;
  scale: number;
  pins: PinsProps;
  m: Messages;
}) {
  const top = geometry.edge + (geometry.bar ? geometry.bar.height + geometry.bar.line : 0);
  return (
    <nav
      aria-label={m["mockups.comments.pins"]()}
      data-pin-layer=""
      style={{
        position: "absolute",
        insetInlineStart: geometry.edge * scale,
        insetBlockStart: top * scale,
        inlineSize: geometry.page.width * scale,
        blockSize: geometry.page.height * scale,
        pointerEvents: "none",
      }}
    >
      {pins.spots.map((spot) => (
        <button
          key={spot.id}
          type="button"
          data-pin={spot.number}
          aria-pressed={spot.selected}
          aria-label={m["mockups.comments.pin"]({ number: spot.number, text: spot.text })}
          title={m["mockups.comments.select"]({ number: spot.number })}
          onClick={() => pins.onPin(spot.id)}
          style={{
            position: "absolute",
            // The board sets the dot a little inside the element's corner.
            insetInlineStart: Math.max(0, spot.x * scale - PIN_SIZE / 2 - 3),
            insetBlockStart: Math.max(0, spot.y * scale - PIN_SIZE / 2),
            boxSizing: "border-box",
            display: "grid",
            placeItems: "center",
            inlineSize: PIN_SIZE,
            blockSize: PIN_SIZE,
            padding: 0,
            border: "2px solid #fff",
            borderRadius: PIN_SIZE / 2,
            background: spot.resolved ? PIN_GREY : PIN_BLUE,
            color: "#fff",
            font: "inherit",
            fontSize: 12,
            fontWeight: 600,
            lineHeight: 1,
            boxShadow: spot.selected ? "0 0 0 2px var(--ko-ring)" : "0 1px 3px rgb(0 0 0 / 20%)",
            pointerEvents: "auto",
            cursor: "pointer",
          }}
        >
          {spot.number}
        </button>
      ))}
    </nav>
  );
}
