import {
  type CSSProperties,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Icon } from "../components/icon.tsx";

/** The zoom steps, in percent: `−` and `+` go from one to the next, the percent button goes back to 100. */
export const DIAGRAM_ZOOM_STEPS = [50, 67, 75, 90, 100, 110, 125, 150, 200] as const;
/** The room kept around the drawing when it is fitted to the window (px, on each side together). */
const FIT_MARGIN = 56;
const MINIMAP_WIDTH = 188;

/** A box of the drawing, in its own pixels. */
export interface DiagramBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** What the mini-map draws: a zone (a domain, a layer), a node, the node that is selected. */
export interface DiagramMiniItem extends DiagramBox {
  readonly id: string;
  readonly tone: "zone" | "node" | "current";
}

export interface DiagramCanvasLabels {
  /** The drawing's accessible name (`Diagramme de toute la base`). */
  readonly canvas: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  /** `Ajuster`: fits the whole drawing in the window. */
  readonly fit: string;
  /** The percent button's accessible name, given the percent: `Zoom 72 %, revenir à 100 %`. */
  readonly zoom: (percent: number) => string;
  readonly minimap: string;
}

export interface DiagramCanvasProps {
  /** The drawing's size, in its own pixels. */
  readonly width: number;
  readonly height: number;
  readonly labels: DiagramCanvasLabels;
  /** The line above the drawing (`12 tables · 5 domaines · 14 relations`). */
  readonly summary?: ReactNode;
  /** The tools at the end of that line (the level of detail, `Aller à une table`, `Fiche`). */
  readonly tools?: ReactNode;
  /** The legend under the drawing. */
  readonly legend?: ReactNode;
  /** What the mini-map shows once the drawing is larger than the window; none when left out. */
  readonly minimap?: readonly DiagramMiniItem[];
  /** The box to bring into view when it changes (the table a person went to). */
  readonly focus?: DiagramBox | null;
  /** The drawing is fitted again when it changes (another domain, another level of detail). */
  readonly resetKey?: string;
  /** The nodes, the lines and their labels, placed in the drawing's pixels. */
  readonly children: ReactNode;
}

const clampStep = (index: number) => Math.max(0, Math.min(DIAGRAM_ZOOM_STEPS.length - 1, index));

/** The next step from `percent`, up (`1`) or down (`-1`). Pure. */
export function nextZoom(percent: number, direction: 1 | -1): number {
  const at = DIAGRAM_ZOOM_STEPS.findIndex((step) => step >= percent);
  if (at === -1) return DIAGRAM_ZOOM_STEPS.at(-1) as number;
  const exact = DIAGRAM_ZOOM_STEPS[at] === percent;
  const index = direction > 0 ? (exact ? at + 1 : at) : at - 1;
  return DIAGRAM_ZOOM_STEPS[clampStep(index)] as number;
}

/** The scale that fits a `width` × `height` drawing in a `room` viewport, never above 1. Pure. */
export function fitScale(
  width: number,
  height: number,
  room: { readonly width: number; readonly height: number },
): number {
  if (width <= 0 || height <= 0) return 1;
  const scale = Math.min(1, (room.width - FIT_MARGIN) / width, (room.height - FIT_MARGIN) / height);
  return Math.max(0.2, Number.isFinite(scale) ? scale : 1);
}

/**
 * A drawing that fills its window (KO-1304 and KO-1310 redone on boards DaDonnees and DaArchi): the summary and the
 * tools above, the dotted canvas, the legend and the zoom under it. Fitted to the window by default (`Ajuster`); `−`,
 * `+`, Ctrl or ⌘ with the wheel zoom by steps, a drag on the canvas moves it, and the mini-map shows where one is once
 * the drawing is larger than the window.
 */
export function DiagramCanvas({
  width,
  height,
  labels,
  summary,
  tools,
  legend,
  minimap,
  focus,
  resetKey,
  children,
}: DiagramCanvasProps) {
  const scroller = useRef<HTMLElement>(null);
  const [room, setRoom] = useState({ width: 1000, height: 600 });
  const [zoom, setZoom] = useState<number | null>(null);
  const [view, setView] = useState({ left: 0, top: 0 });
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const measure = () => {
      if (element.clientWidth > 0 && element.clientHeight > 0) {
        setRoom({ width: element.clientWidth, height: element.clientHeight });
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Another domain or another level of detail: the new drawing is fitted again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: resetKey is the trigger itself.
  useEffect(() => setZoom(null), [resetKey]);

  const fit = fitScale(width, height, room);
  const scale = zoom === null ? fit : zoom / 100;
  const percent = Math.round(scale * 100);
  const zoomed = zoom !== null && scale > fit + 0.001;

  useEffect(() => {
    const element = scroller.current;
    if (!element || !focus || !zoomed) return;
    const left = (focus.x + focus.w / 2) * scale - element.clientWidth / 2;
    const top = (focus.y + focus.h / 2) * scale - element.clientHeight / 2;
    element.scrollTo?.({ left: Math.max(0, left), top: Math.max(0, top), behavior: "smooth" });
  }, [focus, scale, zoomed]);

  const zoomBy = useCallback(
    (direction: 1 | -1) =>
      setZoom((current) => nextZoom(current ?? Math.round(fit * 100), direction)),
    [fit],
  );

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomBy(event.deltaY < 0 ? 1 : -1);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    const element = scroller.current;
    const target = event.target as HTMLElement;
    // Only the canvas itself moves: a node, a label or a button keeps its click.
    if (!element || event.button !== 0 || target.closest("button, a, input, [data-diagram-node]")) {
      return;
    }
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      left: element.scrollLeft,
      top: element.scrollTop,
    };
    element.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const element = scroller.current;
    const from = drag.current;
    if (!element || !from) return;
    element.scrollLeft = from.left - (event.clientX - from.x);
    element.scrollTop = from.top - (event.clientY - from.y);
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const sizer: CSSProperties = { inlineSize: width * scale, blockSize: height * scale };
  const world: CSSProperties = {
    inlineSize: width,
    blockSize: height,
    transform: `scale(${scale.toFixed(4)})`,
  };
  const miniScale = MINIMAP_WIDTH / Math.max(1, width);
  const miniHeight = Math.round(height * miniScale);
  const shownMini = zoomed && minimap && minimap.length > 0;

  return (
    <div className="ko-diagram">
      {summary || tools ? (
        <div className="ko-diagram__bar">
          <p className="ko-diagram__summary">{summary}</p>
          <div className="ko-diagram__tools">{tools}</div>
        </div>
      ) : null}
      <div className="ko-diagram__viewport">
        <section
          ref={scroller}
          className="ko-diagram__scroller"
          aria-label={labels.canvas}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onScroll={(event) =>
            setView({ left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop })
          }
        >
          <div className="ko-diagram__sizer" style={sizer}>
            <div className="ko-diagram__world" style={world}>
              {children}
            </div>
          </div>
        </section>
        {shownMini ? (
          <button
            type="button"
            className="ko-diagram__minimap"
            aria-label={labels.minimap}
            style={{ inlineSize: MINIMAP_WIDTH, blockSize: miniHeight }}
            onClick={(event) => {
              const element = scroller.current;
              if (!element) return;
              const box = event.currentTarget.getBoundingClientRect();
              const x = (event.clientX - box.left - 10) / miniScale;
              const y = (event.clientY - box.top - 10) / miniScale;
              element.scrollTo?.({
                left: Math.max(0, x * scale - element.clientWidth / 2),
                top: Math.max(0, y * scale - element.clientHeight / 2),
              });
            }}
          >
            <span className="ko-diagram__minimap-inner" aria-hidden="true">
              {minimap.map((item) => (
                <span
                  key={item.id}
                  className={`ko-diagram__mini ko-diagram__mini--${item.tone}`}
                  style={{
                    insetInlineStart: item.x * miniScale,
                    insetBlockStart: item.y * miniScale,
                    inlineSize: Math.max(2, item.w * miniScale),
                    blockSize: Math.max(2, item.h * miniScale),
                  }}
                />
              ))}
              <span
                className="ko-diagram__mini-view"
                style={{
                  insetInlineStart: (view.left / scale) * miniScale,
                  insetBlockStart: (view.top / scale) * miniScale,
                  inlineSize: Math.min(MINIMAP_WIDTH, (room.width / scale) * miniScale),
                  blockSize: Math.min(miniHeight, (room.height / scale) * miniScale),
                }}
              />
            </span>
          </button>
        ) : null}
      </div>
      <div className="ko-diagram__foot">
        <div className="ko-diagram__legend">{legend}</div>
        <fieldset className="ko-diagram__zoom" aria-label={labels.zoom(percent)}>
          <button
            type="button"
            className="ko-diagram__zoom-button"
            aria-label={labels.zoomOut}
            disabled={percent <= DIAGRAM_ZOOM_STEPS[0]}
            onClick={() => zoomBy(-1)}
          >
            <Icon name="remove" size={18} />
          </button>
          <button
            type="button"
            className="ko-diagram__zoom-percent"
            aria-label={labels.zoom(percent)}
            onClick={() => setZoom(100)}
          >
            {percent} %
          </button>
          <button
            type="button"
            className="ko-diagram__zoom-button"
            aria-label={labels.zoomIn}
            disabled={percent >= (DIAGRAM_ZOOM_STEPS.at(-1) as number)}
            onClick={() => zoomBy(1)}
          >
            <Icon name="add" size={18} />
          </button>
          <button
            type="button"
            className="ko-diagram__fit"
            aria-pressed={zoom === null}
            onClick={() => setZoom(null)}
          >
            <Icon name="fit_screen" size={18} />
            {labels.fit}
          </button>
        </fieldset>
      </div>
    </div>
  );
}
