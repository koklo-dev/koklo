import { type CSSProperties, useEffect, useState } from "react";
import { webFontFaces, webFontsNamedIn } from "../fonts/web-fonts.ts";
import { FRAME_SANDBOX, frameDocument } from "./frame-document.ts";
import type { FrameGeometry } from "./frames.ts";

/**
 * The frame's edge and page as the boards draw them: the phone's dark edge, the browser's pale window. In the dark
 * theme the boards keep the phone's edge at #1D1B1F, which hardly shows on the dark canvas (KO-810): it takes the
 * theme's strong border there, so the phone keeps its outline (KO-811).
 */
const DARK_EDGE = "light-dark(#1D1B1F, #4a4756)";
const LOOK = {
  phone: { edge: DARK_EDGE, ground: "#FBF6F1", shadow: "rgba(40,30,60,.18)" },
  tablet: { edge: DARK_EDGE, ground: "#FBF6F1", shadow: "rgba(40,30,60,.18)" },
  desktop: { edge: "#d9d4dc", ground: "#FBF6F1", shadow: "rgba(40,30,60,.16)" },
} as const;

/**
 * The fonts a document names that Koklo serves (the charte's free fonts, KO-705), as `@font-face` rules carried inside;
 * undefined while they are read, so the frame is drawn once, with its fonts.
 */
export function useFrameFonts(html: string): string | undefined {
  const names = webFontsNamedIn(html).join("|");
  const [faces, setFaces] = useState<{ names: string; css: string }>();
  useEffect(() => {
    let live = true;
    void webFontFaces(names ? names.split("|") : []).then(
      (css) => live && setFaces({ names, css }),
    );
    return () => {
      live = false;
    };
  }, [names]);
  return faces?.names === names ? faces.css : undefined;
}

/**
 * A mockup in its support's frame (KO-802): the document in an `iframe` without any sandbox permission (no script, an
 * opaque origin, no form, no popup), its Content Security Policy first in its head (`FRAME_CSP`: nothing is fetched,
 * fonts and images are carried inside), laid out at its support's width and scaled to the size the canvas gives it.
 * The frame keeps the mockup's own colours whatever Koklo's theme (`color-scheme: light`).
 */
export function MockupFrame({
  html,
  geometry,
  scale,
  address,
  title,
}: {
  html: string;
  geometry: FrameGeometry;
  scale: number;
  /** The page's address, in the desktop's bar. */
  address?: string | null;
  /** The frame's accessible name. */
  title: string;
}) {
  const faces = useFrameFonts(html);
  const look = LOOK[geometry.support];
  const { bar } = geometry;
  const frame: CSSProperties = {
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    inlineSize: geometry.width,
    blockSize: geometry.height,
    border: `${geometry.edge}px solid ${look.edge}`,
    borderRadius: geometry.radius,
    background: look.ground,
    boxShadow: `0 ${geometry.shadow.y}px ${geometry.shadow.blur}px ${look.shadow}`,
    overflow: "hidden",
    transform: `scale(${scale})`,
    transformOrigin: "0 0",
  };
  return (
    <div style={frame} data-frame={geometry.support}>
      {bar ? (
        <div
          aria-hidden="true"
          style={{
            flex: "none",
            display: "flex",
            alignItems: "center",
            gap: bar.gap,
            blockSize: bar.height,
            paddingInline: bar.padding,
            background: "#efeae6",
            borderBlockEnd: `${bar.line}px solid #e2dbd6`,
          }}
        >
          {["#e5534b", "#e3a33b", "#4caf50"].map((color) => (
            <span
              key={color}
              style={{
                flex: "none",
                inlineSize: bar.dot,
                blockSize: bar.dot,
                borderRadius: bar.dot / 2,
                background: color,
              }}
            />
          ))}
          {address ? (
            <span
              style={{
                marginInlineStart: bar.font,
                fontFamily: "var(--ko-font)",
                fontSize: bar.font,
                color: "#6B5F68",
                whiteSpace: "nowrap",
              }}
            >
              {address}
            </span>
          ) : null}
        </div>
      ) : null}
      {faces === undefined ? (
        <div style={{ inlineSize: geometry.page.width, blockSize: geometry.page.height }} />
      ) : (
        <iframe
          title={title}
          sandbox={FRAME_SANDBOX}
          srcDoc={frameDocument(html, faces)}
          referrerPolicy="no-referrer"
          data-ready="true"
          style={{
            display: "block",
            flex: "none",
            inlineSize: geometry.page.width,
            blockSize: geometry.page.height,
            border: 0,
            colorScheme: "light",
            background: "#fff",
          }}
        />
      )}
    </div>
  );
}
