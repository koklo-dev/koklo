import * as RadixTabs from "@radix-ui/react-tabs";
import type { ReactNode } from "react";
import { cx } from "../class-names.ts";

export interface TabItem {
  /** A stable identifier without spaces ("sheet", "yaml"): it ends up in element ids. */
  value: string;
  label: ReactNode;
  content: ReactNode;
}

export interface TabsProps {
  /** Accessible name of the tab list. */
  label: string;
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /**
   * underline: the parts of one item (a ticket: "À construire", "Session", "Historique").
   * segmented: two or three views of the same thing ("Fiche" / "YAML").
   */
  appearance?: "underline" | "segmented";
  className?: string;
  /** A class added to the tab list, such as `ko-segmented--large` for the larger pill-shaped choice. */
  listClassName?: string;
}

/** Tabs only live inside a detail page; the side bar stays the navigation. Arrow keys move between tabs. */
export function Tabs({
  label,
  items,
  value,
  defaultValue,
  onValueChange,
  appearance = "underline",
  className,
  listClassName,
}: TabsProps) {
  return (
    <RadixTabs.Root
      className={cx("ko-tabs", className)}
      value={value}
      defaultValue={defaultValue ?? items[0]?.value}
      onValueChange={onValueChange}
    >
      <RadixTabs.List
        aria-label={label}
        className={cx(appearance === "segmented" ? "ko-segmented" : "ko-tabs__list", listClassName)}
      >
        {items.map((item) => (
          <RadixTabs.Trigger
            key={item.value}
            value={item.value}
            className={appearance === "segmented" ? "ko-segmented__item" : "ko-tabs__tab"}
          >
            {item.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {items.map((item) => (
        <RadixTabs.Content key={item.value} value={item.value} className="ko-tabs__panel">
          {item.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
