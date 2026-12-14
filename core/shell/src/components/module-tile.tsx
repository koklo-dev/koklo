import { cx, Icon } from "@koklo/ui";
import type { CSSProperties } from "react";

export interface ModuleTileProps {
  /** The module's colour, `#rrggbb`: the bottom of the gradient, its top a lighter mix. */
  color: string;
  icon: string;
  size: number;
  className?: string;
}

/** An app's tile in its module's colour. Decorative: the name next to it, or the button's label, carries meaning. */
export function ModuleTile({ color, icon, size, className }: ModuleTileProps) {
  const style = {
    "--ko-tile-from": `color-mix(in srgb, ${color} 72%, #ffffff)`,
    "--ko-tile-to": color,
    inlineSize: size,
    blockSize: size,
    borderRadius: Math.round(size * 0.29),
  } as CSSProperties;
  return (
    <span
      aria-hidden="true"
      className={cx("ko-app-tile", "ko-shell-tile", className)}
      style={style}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} />
    </span>
  );
}

/** Koklo's own tile, the only purple one; its letter is half the tile, like the icons of the other tiles. */
export function KokloTile({ size, letter }: { size: number; letter: string }) {
  const style = {
    inlineSize: size,
    blockSize: size,
    borderRadius: Math.round(size * 0.29),
    fontSize: Math.round(size * 0.5),
  };
  return (
    <span aria-hidden="true" className="ko-shell-koklo-tile" style={style}>
      {letter}
    </span>
  );
}
