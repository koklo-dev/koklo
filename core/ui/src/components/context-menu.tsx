import * as RadixContextMenu from "@radix-ui/react-context-menu";
import type { ReactElement } from "react";
import { cx } from "../class-names.ts";
import { Icon } from "./icon.tsx";
import { useLayerContainer } from "./layer.tsx";
import type { MenuEntry } from "./menu.tsx";

export interface ContextMenuProps {
  /** The area a right-click (or the context menu key, or Shift+F10) opens the menu on. */
  children: ReactElement;
  entries: MenuEntry[];
  /** Accessible name of the menu ("Bureau"). */
  label: string;
  /** Where the menu is mounted; the layer provider (the shell), else document.body. */
  container?: HTMLElement | null;
  className?: string;
}

/**
 * The menu of a right-click, at the pointer. Built on Radix ContextMenu: arrow keys move, Escape closes, and focus
 * goes back where it was. Same entries and look as `Menu`.
 */
export function ContextMenu({ children, entries, label, container, className }: ContextMenuProps) {
  const layer = useLayerContainer(container);
  return (
    // Not modal: Radix would hide the rest of the page with aria-hidden while it stays focusable (axe
    // aria-hidden-focus, KO-025). Arrow keys, Escape and focus return work the same.
    <RadixContextMenu.Root modal={false}>
      <RadixContextMenu.Trigger asChild>{children}</RadixContextMenu.Trigger>
      <RadixContextMenu.Portal container={layer}>
        {/* Its corner right at the pointer, as on the boards (FinMenuBureau). */}
        <RadixContextMenu.Content
          aria-label={label}
          sideOffset={0}
          className={cx("ko-menu", className)}
        >
          {entries.map((entry) =>
            entry.kind === "separator" ? (
              <RadixContextMenu.Separator key={entry.id} className="ko-menu__separator" />
            ) : (
              <RadixContextMenu.Item
                key={entry.id}
                disabled={entry.disabled}
                onSelect={entry.onSelect}
                data-selected={entry.selected ? "" : undefined}
                className={cx("ko-menu__item", entry.tone === "danger" && "ko-menu__item--danger")}
              >
                {entry.icon ? <Icon name={entry.icon} size={18} className="ko-menu__icon" /> : null}
                <span className="ko-menu__label">{entry.label}</span>
                {entry.hint ? <span className="ko-menu__hint">{entry.hint}</span> : null}
              </RadixContextMenu.Item>
            ),
          )}
        </RadixContextMenu.Content>
      </RadixContextMenu.Portal>
    </RadixContextMenu.Root>
  );
}
