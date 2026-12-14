import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

/** Says a text to screen readers without moving focus. */
export type Announce = (text: string) => void;

const AnnounceContext = createContext<Announce | null>(null);

/**
 * One polite live region for a whole app (KO-025): banners and Koklo's answers are said through it. The region is
 * on the page before anything is said, so screen readers notice each change; a region added together with its text
 * is often not read.
 */
export function LiveAnnouncer({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState({ text: "", turn: 0 });
  const announce = useCallback<Announce>((text) => {
    // The same text said twice is still a change: the invisible mark alternates.
    setMessage((previous) => ({ text, turn: previous.turn + 1 }));
  }, []);
  return (
    <AnnounceContext.Provider value={announce}>
      {children}
      <div role="status" aria-live="polite" aria-atomic="true" className="ko-visually-hidden">
        {message.text ? `${message.text}${message.turn % 2 === 0 ? " " : ""}` : ""}
      </div>
    </AnnounceContext.Provider>
  );
}

const silent: Announce = () => {};

/** The announcer of the nearest `LiveAnnouncer`; says nothing outside one. */
export function useAnnounce(): Announce {
  return useContext(AnnounceContext) ?? silent;
}

export interface StreamedTextProps {
  /** The text so far: it grows while the answer streams. */
  text: string;
  /** True while words are still arriving. */
  streaming: boolean;
  className?: string;
}

/**
 * Text that arrives word by word, such as Koklo's answers. Shown as it comes; said once, whole, when it is complete,
 * so a screen reader does not read every word as it lands (KO-025).
 */
export function StreamedText({ text, streaming, className }: StreamedTextProps) {
  const announce = useAnnounce();
  const said = useRef<string | null>(streaming ? null : text);
  useEffect(() => {
    if (streaming || said.current === text) return;
    said.current = text;
    if (text) announce(text);
  }, [announce, streaming, text]);
  return (
    <div className={className} aria-busy={streaming || undefined}>
      {text}
    </div>
  );
}
