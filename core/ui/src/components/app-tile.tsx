import type { CSSProperties } from "react";
import { cx } from "../class-names.ts";
import { Icon } from "./icon.tsx";

/** The app colours. Each app picks one; purple is not among them, it belongs to Koklo. */
export const APP_COLORS = [
  "blue",
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "cyan",
  "emerald",
  "pink",
  "rose",
  "slate",
  "graphite",
] as const;

export type AppColor = (typeof APP_COLORS)[number];

export interface AppTileProps {
  color: AppColor;
  /** The app's fixed icon. */
  icon: string;
  size?: number;
  className?: string;
}

/** An app's tile, in the app's own colour. Decorative: the app name next to it carries the meaning. */
export function AppTile({ color, icon, size = 44, className }: AppTileProps) {
  const style = {
    "--ko-tile-from": `var(--ko-app-${color}-from)`,
    "--ko-tile-to": `var(--ko-app-${color}-to)`,
    inlineSize: size,
    blockSize: size,
    borderRadius: Math.round(size * 0.29),
  } as CSSProperties;
  return (
    <span aria-hidden="true" className={cx("ko-app-tile", className)} style={style}>
      <Icon name={icon} size={Math.round(size * 0.55)} />
    </span>
  );
}
