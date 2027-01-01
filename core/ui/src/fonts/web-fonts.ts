import { useEffect, useState } from "react";

/**
 * The free fonts a client's design system may use (sprint 7, KO-702 `FREE_FONTS`), self-hosted like the app's own
 * Instrument Sans: each one is a `@fontsource` package bundled with the web app and fetched from it, never from a font
 * service. Nothing is loaded until a page shows the font (the Design's charte, KO-704), and only the faces it draws:
 * a variable package holds every weight in one file per script.
 */
interface WebFont {
  /** The family its `@font-face` rules declare (`Fraunces Variable` for a variable package). */
  readonly family: string;
  readonly load: () => Promise<unknown>;
}

const WEB_FONTS: Readonly<Record<string, WebFont>> = {
  fraunces: {
    family: "Fraunces Variable",
    load: () => import("@fontsource-variable/fraunces"),
  },
  "playfair display": {
    family: "Playfair Display Variable",
    load: () => import("@fontsource-variable/playfair-display"),
  },
  lora: { family: "Lora Variable", load: () => import("@fontsource-variable/lora") },
  "source serif 4": {
    family: "Source Serif 4 Variable",
    load: () => import("@fontsource-variable/source-serif-4"),
  },
  "libre baskerville": {
    family: "Libre Baskerville Variable",
    load: () => import("@fontsource-variable/libre-baskerville"),
  },
  "eb garamond": {
    family: "EB Garamond Variable",
    load: () => import("@fontsource-variable/eb-garamond"),
  },
  "cormorant garamond": {
    family: "Cormorant Garamond Variable",
    load: () => import("@fontsource-variable/cormorant-garamond"),
  },
  merriweather: {
    family: "Merriweather Variable",
    load: () => import("@fontsource-variable/merriweather"),
  },
  // The only one without a variable package: one weight, the one it is drawn in.
  "dm serif display": {
    family: "DM Serif Display",
    load: () => import("@fontsource/dm-serif-display/400.css"),
  },
  inter: { family: "Inter Variable", load: () => import("@fontsource-variable/inter") },
  "instrument sans": {
    family: "Instrument Sans Variable",
    load: () => import("@fontsource-variable/instrument-sans"),
  },
  "dm sans": { family: "DM Sans Variable", load: () => import("@fontsource-variable/dm-sans") },
  "work sans": {
    family: "Work Sans Variable",
    load: () => import("@fontsource-variable/work-sans"),
  },
  manrope: { family: "Manrope Variable", load: () => import("@fontsource-variable/manrope") },
  "nunito sans": {
    family: "Nunito Sans Variable",
    load: () => import("@fontsource-variable/nunito-sans"),
  },
  "source sans 3": {
    family: "Source Sans 3 Variable",
    load: () => import("@fontsource-variable/source-sans-3"),
  },
  "ibm plex sans": {
    family: "IBM Plex Sans Variable",
    load: () => import("@fontsource-variable/ibm-plex-sans"),
  },
  "space grotesk": {
    family: "Space Grotesk Variable",
    load: () => import("@fontsource-variable/space-grotesk"),
  },
  outfit: { family: "Outfit Variable", load: () => import("@fontsource-variable/outfit") },
  rubik: { family: "Rubik Variable", load: () => import("@fontsource-variable/rubik") },
  karla: { family: "Karla Variable", load: () => import("@fontsource-variable/karla") },
  montserrat: {
    family: "Montserrat Variable",
    load: () => import("@fontsource-variable/montserrat"),
  },
};

const keyOf = (name: string) => name.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

/** The names of the fonts the app serves itself, as a design system names them (`Fraunces`, `Source Serif 4`). */
export const WEB_FONT_NAMES: readonly string[] = Object.keys(WEB_FONTS);

/** Whether the app serves that font itself (case and spaces aside). */
export const hasWebFont = (name: string): boolean => keyOf(name) in WEB_FONTS;

const GENERIC = new Set(["serif", "sans-serif", "monospace", "cursive", "system-ui", "ui-serif"]);
const quoted = (family: string) =>
  GENERIC.has(family.toLowerCase()) ? family : `"${family.replace(/["\\]/g, "")}"`;

/**
 * The CSS `font-family` that draws a design system's typeface: the family the app serves (when it does), the font's
 * own name (installed on the device), its fallback, then a generic family. `Fraunces`, `Georgia` gives
 * `"Fraunces Variable", "Fraunces", "Georgia", serif`.
 */
export function webFontStack(name: string, fallback: string, generic = "sans-serif"): string {
  const served = WEB_FONTS[keyOf(name)]?.family;
  const families = [served, name.trim(), fallback.trim()].filter((family): family is string =>
    Boolean(family),
  );
  return [...new Set(families)].map(quoted).concat(generic).join(", ");
}

const loading = new Map<string, Promise<boolean>>();

/**
 * Loads the fonts' faces from the app (once per font) and waits until the browser can draw them; resolves false for
 * a font the app does not serve or that failed to load (the page keeps its fallback). Outside a browser (tests, the
 * server) nothing is loaded.
 */
export function loadWebFonts(names: readonly string[]): Promise<boolean> {
  if (typeof document === "undefined" || !("fonts" in document)) return Promise.resolve(false);
  return Promise.all(names.map(loadOne)).then((loaded) => loaded.every(Boolean));
}

function loadOne(name: string): Promise<boolean> {
  const key = keyOf(name);
  const font = WEB_FONTS[key];
  if (!font) return Promise.resolve(false);
  let pending = loading.get(key);
  if (!pending) {
    pending = font
      .load()
      // The faces are declared; ask for the normal and semi-bold ones so the page draws without a swap.
      .then(() =>
        Promise.all([
          document.fonts.load(`400 16px ${quoted(font.family)}`),
          document.fonts.load(`600 16px ${quoted(font.family)}`),
        ]),
      )
      .then((faces) => faces.some((face) => face.length > 0))
      .catch(() => {
        loading.delete(key);
        return false;
      });
    loading.set(key, pending);
  }
  return pending;
}

/**
 * Loads the fonts a page shows (the Design's typography sample and components) and says when they are there; the
 * page draws with the fallbacks meanwhile, and keeps them for a font the app does not serve.
 */
export function useWebFonts(names: readonly string[]): boolean {
  const key = names.map(keyOf).join("|");
  const [ready, setReady] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key is the names' content
  useEffect(() => {
    let live = true;
    void loadWebFonts(names).then(() => live && setReady(key));
    return () => {
      live = false;
    };
  }, [key]);
  return ready === key;
}

/** The web fonts a document names in its CSS (`font-family: "Fraunces"`), by their names in `WEB_FONT_NAMES`. */
export function webFontsNamedIn(text: string): string[] {
  const lower = text.toLowerCase();
  return WEB_FONT_NAMES.filter((name) =>
    new RegExp(`["',:\\s]${name.replace(/ /g, "\\s+")}["',;}\\s]`).test(lower),
  );
}

const faces = new Map<string, Promise<string>>();

const asDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** The `@font-face` rules the app declares for a served family, with each file's address resolved. */
function declaredFaces(family: string): { url: string; range: string; weight: string }[] {
  const found: { url: string; range: string; weight: string }[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const style = rule.style;
      const name = style.getPropertyValue("font-family").replace(/["']/g, "").trim();
      if (name !== family || style.getPropertyValue("font-style").trim() === "italic") continue;
      const src = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(style.getPropertyValue("src"))?.[1];
      // Latin and latin-ext only: what a French or English page writes, not every script the package holds.
      if (!src || !/-latin(?:-ext)?-/.test(src)) continue;
      found.push({
        url: new URL(src, sheet.href ?? document.baseURI).href,
        range: style.getPropertyValue("unicode-range").trim(),
        weight: style.getPropertyValue("font-weight").trim() || "400",
      });
    }
  }
  return found;
}

async function facesOf(name: string): Promise<string> {
  const font = WEB_FONTS[keyOf(name)];
  if (!font || !(await loadOne(name))) return "";
  const rules = await Promise.all(
    declaredFaces(font.family).map(async (face) => {
      const response = await fetch(face.url);
      if (!response.ok) return "";
      const data = await asDataUrl(await response.blob());
      const family = quoted(name.trim());
      return `@font-face{font-family:${family};font-style:normal;font-weight:${face.weight};src:url(${data}) format("woff2");${face.range ? `unicode-range:${face.range};` : ""}}`;
    }),
  );
  return rules.join("\n");
}

/**
 * The `@font-face` rules of fonts the app serves, each file carried inside as a `data:` URL, under the font's own name
 * (`Fraunces`, not `Fraunces Variable`): for a document shown in a frame that may load nothing from anywhere (a mockup,
 * KO-802). Only the latin faces, upright. Empty outside a browser, for a font the app does not serve, or when a file
 * cannot be read (the frame keeps the document's fallbacks).
 */
export function webFontFaces(names: readonly string[]): Promise<string> {
  if (typeof document === "undefined" || !("fonts" in document) || typeof fetch === "undefined") {
    return Promise.resolve("");
  }
  return Promise.all(
    names.map((name) => {
      const key = keyOf(name);
      let pending = faces.get(key);
      if (!pending) {
        pending = facesOf(name).catch(() => {
          faces.delete(key);
          return "";
        });
        faces.set(key, pending);
      }
      return pending;
    }),
  ).then((rules) => rules.filter(Boolean).join("\n"));
}
