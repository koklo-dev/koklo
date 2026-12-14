import type { CSSProperties } from "react";
import { cx } from "../class-names.ts";

export interface SkeletonProps {
  /** CSS inline size, such as "62%". */
  width?: string;
  height?: number;
  shape?: "line" | "tile";
  className?: string;
}

/** A ghost line at the size of the content it stands for. Decorative: the container carries aria-busy. */
export function Skeleton({
  width = "100%",
  height = 12,
  shape = "line",
  className,
}: SkeletonProps) {
  const style: CSSProperties = { inlineSize: width, blockSize: height };
  return (
    <span
      aria-hidden="true"
      className={cx("ko-skeleton", `ko-skeleton--${shape}`, className)}
      style={style}
    />
  );
}

export interface SkeletonListProps {
  /** Announced to screen readers while loading, such as "Chargement des tickets". */
  label: string;
  rows?: number;
  className?: string;
}

const widths: [string, string][] = [
  ["62%", "38%"],
  ["48%", "30%"],
  ["70%", "44%"],
];

/** Ghost rows in place of a list. Nothing shows under one second; the caller decides when to mount it. */
export function SkeletonList({ label, rows = 3, className }: SkeletonListProps) {
  return (
    <div role="status" aria-busy="true" className={cx("ko-skeleton-list", className)}>
      <span className="ko-visually-hidden">{label}</span>
      {Array.from({ length: rows }, (_, index) => {
        const [first, second] = widths[index % widths.length] ?? ["60%", "40%"];
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: ghost rows have no identity.
          <span key={index} className="ko-skeleton-list__row">
            <Skeleton shape="tile" width="32px" height={32} />
            <span className="ko-skeleton-list__lines">
              <Skeleton width={first} />
              <Skeleton width={second} />
            </span>
          </span>
        );
      })}
    </div>
  );
}
