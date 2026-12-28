import * as RadixPopover from "@radix-ui/react-popover";
import type { ReactElement, ReactNode } from "react";
import { cx } from "../class-names.ts";
import { useLayerContainer } from "./layer.tsx";

export interface PopoverProps {
  /** The button that opens the panel; it gets `aria-expanded` and `aria-haspopup="dialog"`. */
  trigger: ReactElement;
  /** Accessible name of the panel ("Notifications", "Actions rapides"). */
  label: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "center" | "end";
  /**
   * What the panel lines up with, when not its button: something with a box, such as the bar that holds the button.
   * The button still opens it and gets focus back.
   */
  anchor?: { getBoundingClientRect(): DOMRect } | null;
  /** Where the panel is mounted; the layer provider (the shell), else document.body. */
  container?: HTMLElement | null;
  className?: string;
}

/**
 * A raised panel under its button (notifications, quick actions). Built on Radix Popover: Escape and a click outside
 * close it, and focus goes back to the button that opened it.
 */
export function Popover({
  trigger,
  label,
  children,
  open,
  onOpenChange,
  align = "end",
  anchor,
  container,
  className,
}: PopoverProps) {
  const layer = useLayerContainer(container);
  const controlled = open === undefined ? {} : { open };
  return (
    <RadixPopover.Root {...controlled} onOpenChange={onOpenChange}>
      {anchor ? <RadixPopover.Anchor virtualRef={{ current: anchor }} /> : null}
      <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      <RadixPopover.Portal container={layer}>
        <RadixPopover.Content
          role="dialog"
          aria-label={label}
          align={align}
          sideOffset={8}
          collisionPadding={12}
          className={cx("ko-popover", className)}
        >
          {children}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}
