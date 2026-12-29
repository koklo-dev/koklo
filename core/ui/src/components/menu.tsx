import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import type { ReactElement, ReactNode } from "react";
import { cx } from "../class-names.ts";
import { Icon } from "./icon.tsx";
import { useLayerContainer } from "./layer.tsx";

export type MenuEntry =
  | {
      kind?: "item";
      id: string;
      label: ReactNode;
      onSelect: () => void;
      /** For fixed entries only (an environment kind, a setting); items people create have no icon. */
      icon?: string;
      /** Shown on the right: a count or a short state, only when there is something to count or do. */
      hint?: ReactNode;
      /** The chosen entry of a list: a tinted background, no shadow or border. */
      selected?: boolean;
      tone?: "default" | "danger";
      disabled?: boolean;
    }
  | { kind: "separator"; id: string };

/**
 * What a menu under its button holds besides its entries: a line of text that is not a choice (what the menu is for),
 * and one choice among several.
 */
export type MenuLine =
  | MenuEntry
  /** A line of text that is not a choice: what the menu is for. */
  | { kind: "label"; id: string; label: ReactNode }
  /**
   * One choice among several (the version the desktop follows): the chosen one is checked, the check drawn at the start
   * of every line so the texts line up.
   */
  | {
      kind: "radio";
      id: string;
      /** The id of the chosen item; none is checked when it matches none. */
      value: string | undefined;
      items: readonly { id: string; label: ReactNode; disabled?: boolean }[];
      onValueChange(id: string): void;
      /** Accessible name of the group. */
      label?: string;
    };

export interface MenuProps {
  /** The button that opens the menu (a Button or an IconButton). */
  trigger: ReactElement;
  entries: MenuLine[];
  align?: "start" | "end";
  /** Where the menu is mounted; the layer provider (the shell), else document.body. */
  container?: HTMLElement | null;
  className?: string;
}

/** A menu under its button. Built on Radix DropdownMenu: arrow keys move, Escape closes, focus returns. */
export function Menu({ trigger, entries, align = "start", container, className }: MenuProps) {
  const layer = useLayerContainer(container);
  return (
    // Not modal, for the same reason as ContextMenu: no aria-hidden over focusable content (KO-025).
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal container={layer}>
        <DropdownMenu.Content align={align} sideOffset={6} className={cx("ko-menu", className)}>
          {entries.map((entry) =>
            entry.kind === "separator" ? (
              <DropdownMenu.Separator key={entry.id} className="ko-menu__separator" />
            ) : entry.kind === "label" ? (
              <DropdownMenu.Label key={entry.id} className="ko-menu__note">
                {entry.label}
              </DropdownMenu.Label>
            ) : entry.kind === "radio" ? (
              <DropdownMenu.RadioGroup
                key={entry.id}
                value={entry.value ?? ""}
                onValueChange={entry.onValueChange}
                aria-label={entry.label}
              >
                {entry.items.map((item) => (
                  <DropdownMenu.RadioItem
                    key={item.id}
                    value={item.id}
                    disabled={item.disabled}
                    className="ko-menu__item ko-menu__item--choice"
                  >
                    <span className="ko-menu__check">
                      <DropdownMenu.ItemIndicator>
                        <Icon name="check" size={18} />
                      </DropdownMenu.ItemIndicator>
                    </span>
                    <span className="ko-menu__label">{item.label}</span>
                  </DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
            ) : (
              <DropdownMenu.Item
                key={entry.id}
                disabled={entry.disabled}
                onSelect={entry.onSelect}
                data-selected={entry.selected ? "" : undefined}
                className={cx("ko-menu__item", entry.tone === "danger" && "ko-menu__item--danger")}
              >
                {entry.icon ? <Icon name={entry.icon} size={18} className="ko-menu__icon" /> : null}
                <span className="ko-menu__label">{entry.label}</span>
                {entry.hint ? <span className="ko-menu__hint">{entry.hint}</span> : null}
              </DropdownMenu.Item>
            ),
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
