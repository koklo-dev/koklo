import { type CSSProperties, type ReactNode, useId } from "react";

/** A point of the drawing, in its own pixels. */
export type DiagramPoint = readonly [number, number];

/**
 * A line of a drawing: orthogonal segments through its points. `hot` when it touches what is selected (the accent),
 * `dashed` for what is asynchronous, external or a many-to-many link, an arrow at its end when it has a direction.
 */
export interface DiagramLine {
  readonly id: string;
  readonly points: readonly DiagramPoint[];
  readonly hot?: boolean;
  readonly dashed?: boolean;
  readonly arrow?: boolean;
  /** Thinner, for a sequence's lifelines. */
  readonly thin?: boolean;
}

const pathOf = (points: readonly DiagramPoint[]) =>
  points
    .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");

/** The lines of a drawing, under its nodes, as one SVG the size of the drawing. */
export function DiagramLines({
  width,
  height,
  lines,
}: {
  readonly width: number;
  readonly height: number;
  readonly lines: readonly DiagramLine[];
}) {
  // One id per drawing: two drawings on a page keep their own arrows.
  const id = useId().replace(/:/g, "");
  const arrow = `ko-diagram-arrow-${id}`;
  const hotArrow = `ko-diagram-arrow-hot-${id}`;
  return (
    <svg
      className="ko-diagram__lines"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <marker
          id={arrow}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="9"
          markerHeight="9"
          orient="auto"
        >
          <path d="M0 0 L10 5 L0 10 z" className="ko-diagram__arrow" />
        </marker>
        <marker
          id={hotArrow}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="9"
          markerHeight="9"
          orient="auto"
        >
          <path d="M0 0 L10 5 L0 10 z" className="ko-diagram__arrow ko-diagram__arrow--hot" />
        </marker>
      </defs>
      {/* What is selected is drawn last, above the rest. */}
      {[...lines]
        .sort((a, b) => Number(a.hot ?? false) - Number(b.hot ?? false))
        .map((line) => (
          <path
            key={line.id}
            d={pathOf(line.points)}
            className={[
              "ko-diagram__line",
              line.hot ? "ko-diagram__line--hot" : "",
              line.dashed ? "ko-diagram__line--dashed" : "",
              line.thin ? "ko-diagram__line--thin" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            markerEnd={line.arrow ? `url(#${line.hot ? hotArrow : arrow})` : undefined}
          />
        ))}
    </svg>
  );
}

export interface DiagramTagProps {
  readonly x: number;
  readonly y: number;
  /** Where the tag hangs from its point. */
  readonly align?: "start" | "center" | "end";
  readonly hot?: boolean;
  /** A cardinality (`0..1`): monospace and smaller. */
  readonly mono?: boolean;
  readonly children: ReactNode;
}

/** A small label on a line (a cardinality, `HTTPS`, a step of a flow), on the canvas colour so the line stops under it. */
export function DiagramTag({ x, y, align = "start", hot, mono, children }: DiagramTagProps) {
  const style: CSSProperties = {
    insetInlineStart: x,
    insetBlockStart: y,
    ...(align === "start"
      ? {}
      : { transform: align === "center" ? "translateX(-50%)" : "translateX(-100%)" }),
  };
  return (
    <span
      className={[
        "ko-diagram__tag",
        hot ? "ko-diagram__tag--hot" : "",
        mono ? "ko-diagram__tag--mono" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={style}
    >
      {children}
    </span>
  );
}
