import { Badge, type BadgeTone, Button, Segmented } from "@koklo/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { MockupScreen, MockupScreenState, SupportId } from "../../domain/screens.ts";
import type { MockupRead } from "../../operations/mockup.ts";
import type { ScreensRead } from "../../operations/screens.ts";
import { fitOn, frameGeometry, roomOn } from "../render/frames.ts";
import type { Box } from "../render/layout.ts";
import { MockupFrame } from "../render/mockup-frame.tsx";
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
 * first) and "Jouer". Playing the journey is KO-806's: here "Jouer" only holds its pressed state, left with Escape.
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
          icon="play_arrow"
          aria-pressed={playing}
          onClick={() => onPlay(!playing)}
          style={{ blockSize: 36, paddingInline: 8, gap: 6, fontWeight: 500 }}
        >
          {m["mockups.play.label"]()}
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
  | { readonly kind: "read"; readonly data: NonNullable<MockupRead["mockup"]> };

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
      </section>
    </div>
  );
}
