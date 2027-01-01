/**
 * The document a mockup's frame renders (KO-802), pure: the sanitized HTML with, first in its `<head>`, the frame's
 * Content Security Policy and the charte's fonts carried inside as `data:` URLs. The frame itself is an `iframe` with
 * `sandbox` and no permission at all (neither `allow-scripts` nor `allow-same-origin`), so the document runs no script
 * and has an opaque origin; this policy is the second lock: nothing is fetched from anywhere, Koklo's origin included,
 * not even the fonts, which the window reads from Koklo and hands to the frame.
 */

/** What the frame's document may load: inline styles, and fonts and images carried inside it. Nothing else. */
export const FRAME_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; form-action 'none'; base-uri 'none'";

/** The `sandbox` attribute of the frame: empty, every restriction on (no scripts, no same origin, no forms, no popups). */
export const FRAME_SANDBOX = "";

const escapeAttribute = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** The head's first lines: the policy, no referrer, the fonts' faces (a `</` in them cannot close the style). */
export function frameHead(fontFaces: string): string {
  const faces = fontFaces.replace(/<\//g, "<\\/");
  return (
    `<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(FRAME_CSP)}">` +
    '<meta name="referrer" content="no-referrer">' +
    (faces ? `<style>${faces}</style>` : "")
  );
}

/** The frame's `srcdoc`: the document with the frame's head first, before anything that could load. */
export function frameDocument(html: string, fontFaces = ""): string {
  const head = frameHead(fontFaces);
  const at = /<head\b[^>]*>/i.exec(html);
  if (at)
    return html.slice(0, at.index + at[0].length) + head + html.slice(at.index + at[0].length);
  return `<!doctype html><html><head>${head}</head><body>${html}</body></html>`;
}
