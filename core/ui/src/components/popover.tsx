import * as RadixPopover from "@radix-ui/react-popover";
import type { ReactElement, ReactNode } from "react";
import { cx } from "../class-names.ts";

export interface PopoverProps {
  /** The button that opens the panel; it gets `aria-expanded` and `aria-haspopup="dialog"`. */
  trigger: ReactElement;
  /** Accessible name of the panel ("Notifications", "Actions rapides"). */
  label: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "center" | "end";
  /** Where the panel is mounted; document.body by default. The theme follows the container. */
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
  container,
  className,
}: PopoverProps) {
  const controlled = open === undefined ? {} : { open };
  return (
    <RadixPopover.Root {...controlled} onOpenChange={onOpenChange}>
      <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      <RadixPopover.Portal container={container}>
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
