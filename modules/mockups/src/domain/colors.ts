/**
 * The colours a mockup writes (KO-803), pure: read from CSS as a browser reads them (`#4a2545`, `#fff`, `rgb()`,
 * `hsl()`, the named colours) and compared with the charte's. A colour is the charte's when it is one of its colours,
 * or derived from one: that colour lighter, darker or see-through, which keeps its hue and never gains chroma (in
 * OKLCH, the space where a tint keeps its hue). The greys, barely tinted, white and black are drawn from any charte
 * (the ink's lighter and darker ends). A pure red in a charte of plums and creams is not.
 */

export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/** The CSS named colours, as `name` and `rrggbb`. */
const NAMED =
  "aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000 " +
  "blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 " +
  "chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b " +
  "darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b " +
  "darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a " +
  "darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1 " +
  "darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff " +
  "firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 " +
  "goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 " +
  "indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 " +
  "lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 " +
  "lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa " +
  "lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 " +
  "linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 " +
  "mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc " +
  "mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead " +
  "navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 " +
  "palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 " +
  "peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 " +
  "rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee " +
  "sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa " +
  "springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 " +
  "violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32";

export const NAMED_COLORS: ReadonlyMap<string, string> = (() => {
  const words = NAMED.split(" ");
  const map = new Map<string, string>();
  for (let index = 0; index + 1 < words.length; index += 2) {
    map.set(words[index] as string, `#${words[index + 1]}`);
  }
  return map;
})();

const clamp = (value: number) => Math.min(255, Math.max(0, Math.round(value)));

/** `#4a2545` in lower case, six digits. */
export const hexOf = ({ r, g, b }: Rgb): string =>
  `#${[r, g, b].map((part) => clamp(part).toString(16).padStart(2, "0")).join("")}`;

function fromHex(hex: string): Rgb | null {
  const digits = hex.replace(/^#/, "");
  const full =
    digits.length === 3 || digits.length === 4
      ? digits
          .slice(0, 3)
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : digits.length === 6 || digits.length === 8
        ? digits.slice(0, 6)
        : null;
  if (full === null || !/^[0-9a-f]{6}$/i.test(full)) return null;
  const value = Number.parseInt(full, 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

/** A channel of `rgb()`: a number from 0 to 255, or a percentage. */
const channel = (text: string) =>
  text.endsWith("%") ? (Number.parseFloat(text) * 255) / 100 : Number.parseFloat(text);

function fromHsl(h: number, s: number, l: number): Rgb {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = Math.min(1, Math.max(0, s));
  const light = Math.min(1, Math.max(0, l));
  if (sat === 0) return { r: light * 255, g: light * 255, b: light * 255 };
  const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
  const p = 2 * light - q;
  const part = (t0: number) => {
    const t = t0 < 0 ? t0 + 1 : t0 > 1 ? t0 - 1 : t0;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return { r: part(hue + 1 / 3) * 255, g: part(hue) * 255, b: part(hue - 1 / 3) * 255 };
}

/** A colour function's arguments, with commas or spaces, its alpha after a slash or a fourth comma left out. */
const argumentsOf = (inside: string) =>
  inside
    .split("/")[0]
    ?.split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 3) ?? [];

/** One colour token as the browser reads it; null for what is not a colour (`transparent`, `currentColor`, `var()`). */
export function parseColor(token: string): Rgb | null {
  const text = token.trim().toLowerCase();
  if (text.startsWith("#")) return fromHex(text);
  const fn = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(text);
  if (fn) {
    const parts = argumentsOf(fn[2] as string);
    if (parts.length < 3) return null;
    if (fn[1]?.startsWith("rgb")) {
      const [r, g, b] = parts.map(channel) as [number, number, number];
      return [r, g, b].some(Number.isNaN) ? null : { r: clamp(r), g: clamp(g), b: clamp(b) };
    }
    const [h, s, l] = parts.map((part) => Number.parseFloat(part)) as [number, number, number];
    if ([h, s, l].some(Number.isNaN)) return null;
    const rgb = fromHsl(h, s / 100, l / 100);
    return { r: clamp(rgb.r), g: clamp(rgb.g), b: clamp(rgb.b) };
  }
  const named = NAMED_COLORS.get(text);
  return named ? fromHex(named) : null;
}

/**
 * The colour tokens written in a CSS value, as they are written: hex, the colour functions and the named colours. The
 * value's strings and `url()` are left out first (a font's name, a data image).
 */
export function colorTokensIn(value: string): string[] {
  const bare = value
    .replace(/url\([^)]*\)/gi, " ")
    .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, " ");
  const found: string[] = [];
  const pattern = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\([^)]*\)|(?<![\w-])[a-z]+(?![\w-(])/gi;
  for (const match of bare.matchAll(pattern)) {
    const token = match[0];
    if (/^[a-z]+$/i.test(token) && !NAMED_COLORS.has(token.toLowerCase())) continue;
    if (parseColor(token)) found.push(token);
  }
  return found;
}

interface Lch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
}

const linear = (channel8: number) => {
  const c = channel8 / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** sRGB to OKLCH (Björn Ottosson's OKLab, in polar form). */
export function oklch({ r, g, b }: Rgb): Lch {
  const [lr, lg, lb] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}

/** Below this chroma a colour is a grey, barely tinted: white, black and the inks' greys. */
const GREY = 0.025;
/** How much more chroma than its charte colour a derived colour may have (rounding, a lighter tint's shift). */
const CHROMA_MARGIN = 0.02;
/** How far a derived colour's hue may turn from its charte colour's, in degrees. */
const HUE_MARGIN = 30;

const hueGap = (a: number, b: number) => {
  const gap = Math.abs(a - b) % 360;
  return gap > 180 ? 360 - gap : gap;
};

/** Whether a colour is the charte's: one of its colours, derived from one, or a grey. */
export function isCharteColor(color: Rgb, charte: readonly Rgb[]): boolean {
  const hex = hexOf(color);
  if (charte.some((item) => hexOf(item) === hex)) return true;
  const own = oklch(color);
  if (own.c <= GREY) return true;
  return charte.some((item) => {
    const source = oklch(item);
    return own.c <= source.c + CHROMA_MARGIN && hueGap(own.h, source.h) <= HUE_MARGIN;
  });
}
