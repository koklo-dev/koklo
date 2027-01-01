import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupportId } from "../../domain/screens.ts";
import { frameDocument, PROBE_SANDBOX } from "./frame-document.ts";
import { frameGeometry } from "./frames.ts";
import {
  type Box,
  boxesOf,
  type GotoLink,
  gotoLinksOf,
  type KeyedElement,
  keyedElementsOf,
  type MeasuredFault,
  measureLayout,
} from "./layout.ts";
import { useFrameFonts } from "./mockup-frame.tsx";

/** The measured part of the check, for the supports drawn: measuring, measured, or not measurable here. */
export type LayoutState =
  | { readonly kind: "measuring" }
  | {
      readonly kind: "measured";
      readonly supports: readonly {
        readonly support: SupportId;
        readonly faults: readonly MeasuredFault[];
      }[];
    }
  | { readonly kind: "unavailable" };

export interface LayoutProbe {
  /** The hidden copies, to put anywhere in the window. */
  readonly probes: ReactNode;
  readonly layout: LayoutState;
  /** Where the elements the selectors find stand on a support's page, in its CSS pixels. */
  locate(support: SupportId, selectors: readonly string[]): Box[];
  /**
   * The links of a support's page (`data-goto`, KO-806) and where they stand, in its CSS pixels: "Jouer" lays its hit
   * areas over the frame from them, the frame itself telling the window nothing.
   */
  links(support: SupportId): GotoLink[];
  /**
   * The elements of a support's page that carry `data-k` (KO-807), where they stand and what the Retouche tab shows of
   * them: the canvas lays a hit area on each, the frame itself telling the window nothing.
   */
  elements(support: SupportId): KeyedElement[];
}

/** A short hash of a document (FNV-1a), so a new revision measures again. */
function hashOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${text.length.toString(36)}-${(hash >>> 0).toString(36)}`;
}

/** Waits for the next frame (a timer where no frame comes, as in tests). */
const nextFrame = () =>
  new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });

/**
 * One hidden copy of a support's document, laid out at the support's size with the charte's fonts, measured once it
 * has loaded and its fonts are ready. It is the same document as the frame's, with the same policy; its sandbox only
 * adds `allow-same-origin` (see `PROBE_SANDBOX`) so the window can read its layout. Off-screen, inert, hidden from
 * assistive technologies.
 */
function Probe({
  support,
  html,
  width,
  title,
  onFrame,
  onMeasured,
}: {
  support: SupportId;
  html: string;
  width: number | undefined;
  /** Its name, though nobody reaches it. */
  title: string;
  onFrame(support: SupportId, frame: HTMLIFrameElement | null): void;
  onMeasured(support: SupportId, faults: MeasuredFault[] | null): void;
}) {
  const faces = useFrameFonts(html);
  const geometry = frameGeometry(support, width);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const measure = useCallback(
    async (frame: HTMLIFrameElement) => {
      let document: Document | null = null;
      try {
        document = frame.contentDocument;
      } catch {
        document = null;
      }
      if (!document?.body) {
        if (live.current) onMeasured(support, null);
        return;
      }
      try {
        await document.fonts?.ready;
      } catch {
        // Fonts that failed leave their fallback: the layout is measured as it shows.
      }
      await nextFrame();
      if (live.current) onMeasured(support, measureLayout(document, geometry.page));
    },
    [support, geometry.page, onMeasured],
  );
  if (faces === undefined) return null;
  return (
    <iframe
      ref={(frame) => onFrame(support, frame)}
      title={title}
      aria-hidden="true"
      tabIndex={-1}
      inert
      sandbox={PROBE_SANDBOX}
      srcDoc={frameDocument(html, faces)}
      referrerPolicy="no-referrer"
      data-probe={support}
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

/**
 * The layout check of a revision (KO-803): a hidden copy of each support's document, measured in the browser (texts
 * cut or overlapping, `layout.ts`), and where its elements stand, for the canvas to outline the ones at fault. The
 * frame the team sees runs no script and has no origin, so nothing can be read from it: the copy is how the window
 * measures the same page.
 */
export function useLayoutProbe(
  documents: readonly { readonly support: SupportId; readonly html: string }[],
  widths: Partial<Record<SupportId, number>>,
  /** The copies' names, per support. */
  titleOf: (support: SupportId) => string,
): LayoutProbe {
  const frames = useRef(new Map<SupportId, HTMLIFrameElement>());
  const signature = documents.map((item) => `${item.support}:${hashOf(item.html)}`).join(" ");
  const [results, setResults] = useState<{
    signature: string;
    faults: Partial<Record<SupportId, MeasuredFault[] | null>>;
  }>({ signature, faults: {} });
  const onMeasured = useCallback(
    (support: SupportId, faults: MeasuredFault[] | null) =>
      setResults((before) => ({
        signature,
        faults: { ...(before.signature === signature ? before.faults : {}), [support]: faults },
      })),
    [signature],
  );
  const onFrame = useCallback((support: SupportId, frame: HTMLIFrameElement | null) => {
    if (frame) frames.current.set(support, frame);
    else frames.current.delete(support);
  }, []);
  const faults = results.signature === signature ? results.faults : {};
  const layout = useMemo<LayoutState>(() => {
    if (documents.length === 0) return { kind: "unavailable" };
    const measured = documents.map((item) => faults[item.support]);
    if (measured.some((item) => item === undefined)) return { kind: "measuring" };
    if (measured.some((item) => item === null)) return { kind: "unavailable" };
    return {
      kind: "measured",
      supports: documents.map((item) => ({
        support: item.support,
        faults: faults[item.support] ?? [],
      })),
    };
  }, [documents, faults]);
  const documentOf = useCallback((support: SupportId): Document | null => {
    try {
      return frames.current.get(support)?.contentDocument ?? null;
    } catch {
      return null;
    }
  }, []);
  const locate = useCallback(
    (support: SupportId, selectors: readonly string[]) => {
      const document = documentOf(support);
      if (!document) return [];
      return selectors.flatMap((selector) => boxesOf(document, selector));
    },
    [documentOf],
  );
  const links = useCallback(
    (support: SupportId) => {
      const document = documentOf(support);
      return document ? gotoLinksOf(document) : [];
    },
    [documentOf],
  );
  const elements = useCallback(
    (support: SupportId) => {
      const document = documentOf(support);
      return document ? keyedElementsOf(document) : [];
    },
    [documentOf],
  );
  const probes = (
    <div
      aria-hidden="true"
      style={{ position: "fixed", inlineSize: 0, blockSize: 0, overflow: "hidden" }}
    >
      {documents.map((item) => (
        <Probe
          key={`${item.support}:${signature}`}
          support={item.support}
          html={item.html}
          width={widths[item.support]}
          title={titleOf(item.support)}
          onFrame={onFrame}
          onMeasured={onMeasured}
        />
      ))}
    </div>
  );
  return { probes, layout, locate, links, elements };
}
