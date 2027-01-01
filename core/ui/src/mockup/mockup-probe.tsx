import { useEffect, useRef } from "react";
import { frameDocument, PROBE_SANDBOX } from "./frame-document.ts";
import type { FrameGeometry } from "./frames.ts";
import { useFrameFonts } from "./mockup-frame.tsx";

/** Waits for the next frame (a timer where no frame comes, as in tests). */
const nextFrame = () =>
  new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });

/**
 * A hidden copy of a mockup's document (KO-803, shared in KO-809): laid out at its support's size with the charte's
 * fonts, it tells `onReady` its laid-out document once it has loaded and its fonts are ready (null when it cannot be
 * read). It is the same document as the frame's, with the same policy; its sandbox only adds `allow-same-origin`
 * (`PROBE_SANDBOX`) so the window can read its layout, and still no script. Off-screen, inert, hidden from assistive
 * technologies: nobody can reach it. The Mockups canvas measures Koklo's layout check and lays its hit areas from it;
 * the client's screen page lays the hit areas she pins a word on.
 */
export function MockupProbe({
  html,
  geometry,
  title,
  onReady,
  frameRef,
}: {
  html: string;
  geometry: FrameGeometry;
  /** Its name, though nobody reaches it. */
  title: string;
  /** The laid-out document, once its fonts are ready; null when the window cannot read it. */
  onReady(document: Document | null, frame: HTMLIFrameElement): void;
  /** The copy's element, as soon as it is there (and null once it is gone). */
  frameRef?: (frame: HTMLIFrameElement | null) => void;
}) {
  const faces = useFrameFonts(html);
  const live = useRef(true);
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  if (faces === undefined) return null;
  const measure = async (frame: HTMLIFrameElement) => {
    let document: Document | null = null;
    try {
      document = frame.contentDocument;
    } catch {
      document = null;
    }
    if (!document?.body) {
      if (live.current) ready.current(null, frame);
      return;
    }
    try {
      await document.fonts?.ready;
    } catch {
      // Fonts that failed leave their fallback: the layout is read as it shows.
    }
    await nextFrame();
    if (live.current) ready.current(document, frame);
  };
  return (
    <iframe
      ref={frameRef}
      title={title}
      aria-hidden="true"
      tabIndex={-1}
      inert
      sandbox={PROBE_SANDBOX}
      srcDoc={frameDocument(html, faces)}
      referrerPolicy="no-referrer"
      data-probe={geometry.support}
      onLoad={(event) => void measure(event.currentTarget)}
      style={{
        position: "fixed",
        insetInlineStart: -100_000,
        insetBlockStart: 0,
        inlineSize: geometry.page.width,
        blockSize: geometry.page.height,
        border: 0,
        pointerEvents: "none",
        colorScheme: "light",
        background: "#fff",
      }}
    />
  );
}
