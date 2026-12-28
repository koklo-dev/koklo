import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { Button } from "./button.tsx";
import { useLayerContainer } from "./layer.tsx";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The question: "Figer le Fonctionnel pour v0.1.0 ?" */
  title: ReactNode;
  /** What will happen, in one or two sentences. */
  description: ReactNode;
  /** Repeats the verb ("Figer", "Retirer Léa"), never "OK". */
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  /** danger only for what removes or deletes. */
  tone?: "default" | "danger";
  /** Where the dialog is mounted; the layer provider (the shell), else document.body. */
  container?: HTMLElement | null;
}

/**
 * Only for what is hard to undo (freeze, sign, remove someone). Built on Radix AlertDialog: focus is trapped,
 * Escape cancels, the cancel button gets the initial focus, and focus goes back to the opener on close.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  tone = "default",
  container,
}: ConfirmDialogProps) {
  const layer = useLayerContainer(container);
  // The dialog is controlled, without a Radix trigger: remember what had focus before it opened (layout effects
  // run before Radix moves focus into the dialog) and give focus back to it on close.
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open && document.activeElement instanceof HTMLElement)
      opener.current = document.activeElement;
  }, [open]);
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal container={layer}>
        <AlertDialog.Overlay className="ko-dialog__overlay" />
        <AlertDialog.Content
          className="ko-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}
        >
          <AlertDialog.Title className="ko-dialog__title">{title}</AlertDialog.Title>
          <AlertDialog.Description className="ko-dialog__description">
            {description}
          </AlertDialog.Description>
          <div className="ko-dialog__actions">
            <AlertDialog.Cancel asChild>
              <Button size="sm" variant="secondary">
                {cancelLabel}
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button
                size="sm"
                variant={tone === "danger" ? "danger" : "primary"}
                onClick={onConfirm}
              >
                {confirmLabel}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
