import { cx, Icon } from "@koklo/ui";
import type { CSSProperties } from "react";

export interface ModuleTileProps {
  /**
   * The module's colour, `#rrggbb`: the bottom of the gradient. When it is one of the app colours (`--ko-app-*-to`),
   * the top is that colour's pair; otherwise a lighter mix of it.
   */
  color: string;
  icon: string;
  size: number;
  /** The icon's size; half the tile when left out. */
  iconSize?: number;
  /** A folder app's colours (`App.folder`): a plain tile that shows them in place of the icon. */
  folder?: readonly string[];
  className?: string;
}

/** A folder's preview: up to 6 squares on 3 columns, as on the boards' Framing tile. */
function FolderSquares({ colors, size }: { colors: readonly string[]; size: number }) {
  const large = size >= 60;
  const style = {
    "--ko-shell-folder-square": large ? "12px" : "7px",
    "--ko-shell-folder-gap": large ? "4px" : "3px",
    "--ko-shell-folder-radius": large ? "4px" : "2px",
  } as CSSProperties;
  return (
    <span className="ko-shell-folder" style={style}>
      {colors.slice(0, 6).map((color, index) => (
        // The colours are a fixed preview: their position is their identity.
        // biome-ignore lint/suspicious/noArrayIndexKey: a colour may repeat.
        <span key={index} className="ko-shell-folder__square" style={{ background: color }} />
      ))}
    </span>
  );
}

/** An app's tile in its module's colour. Decorative: the name next to it, or the button's label, carries meaning. */
export function ModuleTile({ color, icon, size, iconSize, folder, className }: ModuleTileProps) {
  const style = {
    "--ko-tile-to": color,
    inlineSize: size,
    blockSize: size,
    borderRadius: Math.round(size * 0.29),
  } as CSSProperties;
  if (folder && folder.length > 0)
    return (
      <span
        aria-hidden="true"
        className={cx("ko-shell-plain-tile", className)}
        style={{ inlineSize: size, blockSize: size, borderRadius: Math.round(size * 0.29) }}
      >
        <FolderSquares colors={folder} size={size} />
      </span>
    );
  return (
    <span
      aria-hidden="true"
      data-tile-color={color}
      className={cx("ko-app-tile", "ko-shell-tile", className)}
      style={style}
    >
      <Icon name={icon} size={iconSize ?? Math.round(size * 0.5)} />
    </span>
  );
}

/**
 * Koklo's own tile, the only purple one; its letter is half the tile, like the icons of the other tiles. With an
 * icon, it shows what Koklo did instead (a notification from Koklo, FinNotifications).
 */
export function KokloTile({ size, letter, icon }: { size: number; letter: string; icon?: string }) {
  const style = {
    inlineSize: size,
    blockSize: size,
    borderRadius: Math.round(size * 0.29),
    fontSize: Math.round(size * 0.5),
  };
  return (
    <span aria-hidden="true" className="ko-shell-koklo-tile" style={style}>
      {icon ? <Icon name={icon} size={Math.round(size * 0.5)} /> : letter}
    </span>
  );
}
