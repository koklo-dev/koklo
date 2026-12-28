import * as Dialog from "@radix-ui/react-dialog";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { cx } from "../class-names.ts";
import { useLayerContainer } from "./layer.tsx";

export interface CommandDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Accessible name of the dialog ("Rechercher"). */
  label: string;
  children: ReactNode;
  /** Where the dialog is mounted; the layer provider (the shell), else document.body. */
  container?: HTMLElement | null;
  className?: string;
}

/**
 * A wide panel at the top of the screen over a light backdrop (search ⌘K). Built on Radix Dialog: focus is trapped,
 * Escape and a click on the backdrop close it, and focus goes back to what had it before.
 */
export function CommandDialog({
  open,
  onOpenChange,
  label,
  children,
  container,
  className,
}: CommandDialogProps) {
  const layer = useLayerContainer(container);
  // Opened by a shortcut as often as by a button: remember what had focus and give it back on close.
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open && document.activeElement instanceof HTMLElement)
      opener.current = document.activeElement;
  }, [open]);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={layer}>
        <Dialog.Overlay className="ko-command__overlay" />
        <Dialog.Content
          aria-label={label}
          aria-describedby={undefined}
          className={cx("ko-command", className)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}
        >
          <Dialog.Title className="ko-visually-hidden">{label}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
