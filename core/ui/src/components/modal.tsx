import * as Dialog from "@radix-ui/react-dialog";
import { type ReactNode, type Ref, useLayoutEffect, useRef } from "react";
import { cx } from "../class-names.ts";
import { Icon } from "./icon.tsx";
import { IconButton } from "./icon-button.tsx";
import { useLayerContainer } from "./layer.tsx";

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Icon of the tile before the title (`add`, `check`); no tile without it nor `tile` (a plain dialog, FinVersionsSoumettre). */
  glyph?: string;
  /**
   * The plain dialog's look (centred, tighter, no rim): by default when there is no tile. `false` keeps the window's own
   * look without a tile, pinned with `lift` (FinParNouvelle).
   */
  plain?: boolean;
  /** An app's own tile (`AppTile`) instead of the neutral one: a window about an app's task (inviting, in Team). */
  tile?: ReactNode;
  /**
   * A request to answer (FinAgentsAutoriser): the tile above a centred title and subtitle, no close button; Escape and
   * the window's own buttons close it.
   */
  stacked?: boolean;
  /** The window's width in pixels (580 when left out); never wider than the screen. */
  width?: number;
  /** `done` tints the tile green: what the window says has happened. */
  tone?: "default" | "done";
  /** Accessible name of the close button. */
  closeLabel: string;
  children: ReactNode;
  /**
   * How far above the vertical centre the window's top sits, in pixels (the boards pin their forms there, so that the
   * window does not jump when its content grows). Centred when left out; never above the top of the screen.
   */
  lift?: number;
  /** What gets focus when the window opens (the first field); the title when left out. */
  initialFocus?: Ref<HTMLElement>;
  /** Where the window is mounted; the layer provider (the shell), else document.body. */
  container?: HTMLElement | null;
  className?: string;
  /** The title's element, for the host to move focus to when the content changes. */
  titleRef?: Ref<HTMLHeadingElement>;
}

/**
 * A window over the desktop for one task (a form, a short run of steps): a tile and a title, a close button, then the
 * content (boards FinProjetNouveau, FinProjetCreation). Built on Radix Dialog: focus is trapped, Escape and a click on
 * the backdrop close it, and focus goes back to what opened it.
 */
export function Modal({
  open,
  onOpenChange,
  title,
  subtitle,
  glyph,
  tile,
  stacked = false,
  plain = !tile && !glyph,
  width,
  tone = "default",
  closeLabel,
  children,
  lift,
  initialFocus,
  container,
  className,
  titleRef,
}: ModalProps) {
  const layer = useLayerContainer(container);
  // Opened from a controlled state, not a Radix trigger: remember what had focus and give it back on close.
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open && document.activeElement instanceof HTMLElement)
      opener.current = document.activeElement;
  }, [open]);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={layer}>
        <Dialog.Overlay className="ko-modal__overlay" />
        <Dialog.Content
          aria-describedby={undefined}
          className={cx(
            "ko-modal",
            plain && "ko-modal--plain",
            stacked && "ko-modal--stacked",
            className,
          )}
          style={
            lift === undefined && width === undefined
              ? undefined
              : ({
                  ...(lift === undefined ? {} : { "--ko-modal-lift": `${lift}px` }),
                  ...(width === undefined ? {} : { "--ko-modal-width": `${width}px` }),
                } as object)
          }
          onOpenAutoFocus={(event) => {
            const target = initialFocus && "current" in initialFocus ? initialFocus.current : null;
            if (target) {
              event.preventDefault();
              target.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}
        >
          <header className="ko-modal__header">
            {tile ??
              (glyph ? (
                <span className={cx("ko-modal__tile", tone === "done" && "ko-modal__tile--done")}>
                  <Icon name={glyph} size={24} />
                </span>
              ) : null)}
            <div className="ko-modal__titles">
              <Dialog.Title ref={titleRef} tabIndex={-1} className="ko-modal__title">
                {title}
              </Dialog.Title>
              {subtitle ? <span className="ko-modal__subtitle">{subtitle}</span> : null}
            </div>
            {stacked ? null : (
              <Dialog.Close asChild>
                <IconButton icon="close" label={closeLabel} className="ko-modal__close" />
              </Dialog.Close>
            )}
          </header>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
