import { type PointerEvent, type ReactNode, useRef } from "react";
import { useMessages } from "../lib/i18n.tsx";
import { defaultFrame, useWindows } from "./windows.ts";

type Props = {
  id: string;
  index: number;
  title: string;
  focused: boolean;
  z: number;
  onFocus: () => void;
  onClose: () => void;
  accessory?: ReactNode;
  children: ReactNode;
};

/** Fenêtre déplaçable : le déplacement passe par `transform`, sans recalcul de mise en page. */
export function Window({
  id,
  index,
  title,
  focused,
  z,
  onFocus,
  onClose,
  accessory,
  children,
}: Props) {
  const m = useMessages();
  const stored = useWindows((state) => state.frames[id]);
  const frame = stored ?? defaultFrame(index);
  const move = useWindows((state) => state.move);
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    drag.current = { dx: event.clientX - frame.x, dy: event.clientY - frame.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    move(id, index, {
      x: Math.max(0, event.clientX - drag.current.dx),
      y: Math.max(44, event.clientY - drag.current.dy),
    });
  };

  return (
    <section
      className={`window${focused ? " is-focused" : ""}`}
      style={{
        transform: `translate(${frame.x}px, ${frame.y}px)`,
        width: frame.w,
        height: frame.h,
        zIndex: z,
      }}
      onPointerDownCapture={onFocus}
      aria-label={title}
    >
      <div
        className="window-bar"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        <button
          type="button"
          className="window-close"
          onClick={onClose}
          aria-label={m["web.window.close"]({ title })}
        />
        <h2 className="window-title">{title}</h2>
        <div className="window-accessory">{accessory}</div>
      </div>
      <div className="window-body">{children}</div>
    </section>
  );
}
