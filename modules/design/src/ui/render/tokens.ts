/**
 * The design system's tokens as a screen draws them (KO-704): the colours each component takes, its kind, and the
 * small colour arithmetic the states follow. Shared by the Charte page, the inspector (KO-705) and a screen's sheet
 * (KO-709), so what the team sees is what the coding agent receives. Pure functions: nothing here reads the page.
 */

/** What the renderer needs of a design system: `design.system`'s colours, typography and components. */
export interface SystemTokens {
  readonly colors: readonly { readonly name: string; readonly value: string }[];
  readonly typography: {
    readonly titles: Typeface;
    readonly text: Typeface;
  };
  readonly components: readonly ComponentToken[];
}

export interface Typeface {
  readonly font: string;
  readonly fallback: string;
  readonly weight: number;
  readonly sizes: { readonly phone?: number; readonly desktop?: number; readonly tablet?: number };
  readonly lineHeight: number;
}

export interface ComponentToken {
  readonly name: string;
  readonly role: string;
  /** The names of the colours and typefaces it uses. */
  readonly tokens: readonly string[];
  readonly states: readonly string[];
  /** How the team set it by hand (KO-705); what it leaves out comes from the tokens. */
  readonly look?: LookToken | null | undefined;
}

/** A component's look as the spec keeps it (KO-705): colours by name, sizes in px, each part optional. */
export interface LookToken {
  readonly fill?: string | undefined;
  readonly text?:
    | { readonly color: string; readonly size: number; readonly weight: number }
    | undefined;
  readonly radius?: number | undefined;
  readonly height?: number | undefined;
  readonly padding?: number | undefined;
}

/** `#rrggbb` as its three channels, 0 to 255; black for anything else. */
function channels(value: string): [number, number, number] {
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim())?.[1] ?? "000000";
  return [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [
    number,
    number,
    number,
  ];
}

const hexOf = (rgb: readonly number[]) =>
  `#${rgb
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`.toUpperCase();

/** Relative luminance (WCAG 2) of `#rrggbb`. */
export function luminanceOf(value: string): number {
  const [r, g, b] = channels(value).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast ratio (WCAG 2) of two colours, from 1 to 21. */
export function contrastOf(a: string, b: string): number {
  const [light, dark] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** `a` mixed with `b`: `share` of `b` (0 keeps `a`, 1 gives `b`). */
export function mix(a: string, b: string, share: number): string {
  const [x, y] = [channels(a), channels(b)];
  return hexOf(x.map((c, index) => c + ((y[index] ?? 0) - c) * share));
}

/** `Appuyé` (FinDesignModifierComposant): the charte's states darken a pressed component by 8 %. */
export const PRESSED_DARKEN = 0.08;
/** `Désactivé`: a disabled component is drawn at 40 %. */
export const DISABLED_OPACITY = 0.4;

export const pressed = (value: string) => mix(value, "#000000", PRESSED_DARKEN);

/** The colours of the system by lightness, lightest first. */
const byLight = (colors: SystemTokens["colors"]) =>
  [...colors].sort((a, b) => luminanceOf(b.value) - luminanceOf(a.value));

/**
 * The colours every component shares, from the system's own: `page` its lightest colour (what screens stand on),
 * `ink` its darkest (text), `muted` the ink lightened as far as it stays readable on the page (4.6:1), `line` a hairline
 * of ink on the page, and `raised` white, the face of a field or of a choice not taken.
 */
export interface Palette {
  readonly page: string;
  readonly ink: string;
  readonly muted: string;
  readonly line: string;
  readonly raised: string;
  /** The colour of the system's actions: the first colour that is neither the page nor the ink. */
  readonly action: string;
}

export function paletteOf(system: Pick<SystemTokens, "colors">): Palette {
  const sorted = byLight(system.colors);
  const page = sorted[0]?.value ?? "#FFFFFF";
  const ink = sorted.at(-1)?.value ?? "#000000";
  let muted = ink;
  for (let share = 0.6; share > 0; share -= 0.04) {
    const candidate = mix(ink, page, share);
    if (contrastOf(candidate, page) >= 4.6) {
      muted = candidate;
      break;
    }
  }
  const action =
    system.colors.find((color) => color.value !== page && color.value !== ink)?.value ?? ink;
  return { page, ink, muted, line: mix(page, ink, 0.16), raised: "#FFFFFF", action };
}

/** Of the page and the ink, the one that reads best on `fill`. */
export const textOn = (fill: string, palette: Palette): string =>
  contrastOf(palette.page, fill) >= contrastOf(palette.ink, fill) ? palette.page : palette.ink;

/**
 * The colours a component takes from its tokens: `strong`, the darkest of its colours (the fill of a primary button or
 * of a choice taken, the outline of a secondary one, the text of a field), `soft`, the lightest of the others (what is
 * still to come, a highlight), and `onStrong`, of the page and the ink the one that reads best on `strong`. A component
 * that names no colour takes the system's action colour.
 */
export interface ComponentColors {
  readonly strong: string;
  readonly soft: string;
  readonly onStrong: string;
}

export function colorsOf(
  component: Pick<ComponentToken, "tokens">,
  system: Pick<SystemTokens, "colors">,
  palette: Palette = paletteOf(system),
): ComponentColors {
  const named = component.tokens.flatMap((token) => {
    const color = system.colors.find(
      (item) => item.name.trim().toLowerCase() === token.trim().toLowerCase(),
    );
    return color ? [color.value] : [];
  });
  const sorted = [...new Set(named)].sort((a, b) => luminanceOf(a) - luminanceOf(b));
  const strong = sorted[0] ?? palette.action;
  const others = sorted.slice(1).filter((value) => value !== palette.page);
  const soft = others.at(-1) ?? mix(strong, palette.page, 0.82);
  return { strong, soft, onStrong: textOn(strong, palette) };
}

/** What a component is drawn as, from its name or role (in French or English): the boards' components. */
export type ComponentKind =
  | "primary"
  | "secondary"
  | "hour"
  | "day"
  | "field"
  | "checkbox"
  | "steps"
  | "card"
  | "other";

/** A whole word of `words`, accented letters included (`\b` stops at an accent). */
const word = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, "u");

const KINDS: readonly [ComponentKind, RegExp][] = [
  ["hour", word("heures?|horaires?|cr[ée]neaux|cr[ée]neau|hours?|time ?slots?|times?")],
  ["day", word("jours?|dates?|days?")],
  ["secondary", word("secondaire|secondary")],
  ["primary", word("boutons?|buttons?|cta")],
  ["field", word("champs?|saisie|inputs?|fields?|text ?box")],
  ["checkbox", word("cases?|cocher|checkbox(?:es)?|check ?box")],
  ["steps", word("[ée]tapes?|steps?|progress|progression|stepper")],
  ["card", word("cartes?|cards?|tuiles?|tiles?")],
];

export function kindOf(component: Pick<ComponentToken, "name" | "role">): ComponentKind {
  const name = component.name.toLowerCase();
  const found = KINDS.find(([, pattern]) => pattern.test(name));
  if (found) return found[0];
  return KINDS.find(([, pattern]) => pattern.test(component.role.toLowerCase()))?.[0] ?? "other";
}

/** The order the Charte shows the components in (FinDesignCharte): actions, choices, fields, then the rest. */
const ORDER: readonly ComponentKind[] = [
  "primary",
  "secondary",
  "hour",
  "day",
  "field",
  "checkbox",
  "steps",
  "card",
  "other",
];

/** The components grouped in rows: the buttons side by side, every other component on its own row. */
export function galleryRows<C extends Pick<ComponentToken, "name" | "role">>(
  components: readonly C[],
): { readonly kind: ComponentKind; readonly component: C }[][] {
  const sorted = components
    .map((component, index) => ({ component, kind: kindOf(component), index }))
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.index - b.index);
  const rows: { kind: ComponentKind; component: C }[][] = [];
  for (const { component, kind } of sorted) {
    const last = rows.at(-1);
    const button = kind === "primary" || kind === "secondary";
    if (button && last?.every((item) => item.kind === "primary" || item.kind === "secondary")) {
      last.push({ kind, component });
    } else rows.push([{ kind, component }]);
  }
  return rows;
}

/** The size a typeface is drawn at on a support: its own size there, else the desktop's, else the phone's. */
export function sizeOf(
  typeface: Pick<Typeface, "sizes">,
  support: "phone" | "desktop" | "tablet" = "desktop",
): number {
  const { sizes } = typeface;
  return sizes[support] ?? sizes.desktop ?? sizes.phone ?? sizes.tablet ?? 16;
}

/** The generic family a fallback belongs to: a serif for Georgia and the like, a sans-serif otherwise. */
export const genericOf = (fallback: string): "serif" | "sans-serif" =>
  /georgia|times|serif|garamond|baskerville|cambria|palatino/i.test(fallback) &&
  !/sans/i.test(fallback)
    ? "serif"
    : "sans-serif";

/** The value of the system's colour of that name (case and spaces aside); undefined for a name it does not hold. */
export function colorNamed(
  system: Pick<SystemTokens, "colors">,
  name: string | undefined,
): string | undefined {
  if (!name) return undefined;
  const wanted = name.trim().toLowerCase();
  return system.colors.find((color) => color.name.trim().toLowerCase() === wanted)?.value;
}

/** The name of the system's colour of that value; undefined when it holds none (white, a mix). */
export function nameOfColor(
  system: Pick<SystemTokens, "colors">,
  value: string,
): string | undefined {
  return system.colors.find((color) => color.value.toLowerCase() === value.toLowerCase())?.name;
}

/** The parts of a component's look the inspector sets, by kind: what the renderer draws for it. */
export type LookPart = "fill" | "text" | "radius" | "height" | "padding";

export const LOOK_PARTS: Readonly<Record<ComponentKind, readonly LookPart[]>> = {
  primary: ["fill", "text", "radius", "height", "padding"],
  secondary: ["fill", "text", "radius", "height", "padding"],
  hour: ["fill", "text", "radius", "height"],
  day: ["fill", "text", "radius", "height"],
  field: ["fill", "text", "radius", "height", "padding"],
  checkbox: ["fill", "text", "radius"],
  steps: ["fill"],
  card: ["fill", "text", "radius", "padding"],
  other: ["fill", "text", "radius", "height", "padding"],
};

/**
 * A component as it is drawn: its fill, its text (colour, size in px, weight), its radius, height and inline padding,
 * and its outline. The defaults are the renderer's for its kind, its colours from its tokens (`colorsOf`); what the
 * team set by hand (`look`, KO-705) wins. A colour the look names that the system no longer holds is left out.
 */
export interface DrawnLook {
  readonly fill: string;
  readonly text: { readonly color: string; readonly size: number; readonly weight: number };
  readonly radius: number;
  readonly height: number;
  readonly padding: number;
  readonly border: string;
}

export function lookOf(
  component: ComponentToken,
  system: Pick<SystemTokens, "colors">,
  kind: ComponentKind = kindOf(component),
  palette: Palette = paletteOf(system),
): DrawnLook {
  const colors = colorsOf(component, system, palette);
  const set = component.look ?? {};
  const chosen = colorNamed(system, set.fill);
  const base: Record<
    ComponentKind,
    Omit<DrawnLook, "text"> & { text: Omit<DrawnLook["text"], "color"> }
  > = {
    primary: {
      fill: colors.strong,
      border: colors.strong,
      radius: 12,
      height: 40,
      padding: 20,
      text: { size: 14, weight: 600 },
    },
    secondary: {
      fill: palette.raised,
      border: colors.strong,
      radius: 12,
      height: 40,
      padding: 18,
      text: { size: 14, weight: 600 },
    },
    hour: {
      fill: colors.strong,
      border: colors.strong,
      radius: 8,
      height: 34,
      padding: 0,
      text: { size: 13, weight: 600 },
    },
    day: {
      fill: colors.strong,
      border: colors.strong,
      radius: 10,
      height: 48,
      padding: 0,
      text: { size: 14, weight: 600 },
    },
    field: {
      fill: palette.raised,
      border: palette.line,
      radius: 12,
      height: 44,
      padding: 12,
      text: { size: 14, weight: 400 },
    },
    checkbox: {
      fill: colors.strong,
      border: colors.strong,
      radius: 6,
      height: 22,
      padding: 0,
      text: { size: 14, weight: 400 },
    },
    steps: {
      fill: colors.strong,
      border: colors.strong,
      radius: 3,
      height: 6,
      padding: 0,
      text: { size: 14, weight: 400 },
    },
    card: {
      fill: palette.raised,
      border: palette.line,
      radius: 14,
      height: 0,
      padding: 14,
      text: { size: 14, weight: 600 },
    },
    other: {
      fill: colors.soft,
      border: colors.strong,
      radius: 16,
      height: 32,
      padding: 12,
      text: { size: 13, weight: 600 },
    },
  };
  const drawn = base[kind];
  const fill = chosen ?? drawn.fill;
  // What reads on the fill: the text of what is filled, the component's own colour on what stays light.
  const defaultText: Record<ComponentKind, string> = {
    primary: textOn(fill, palette),
    secondary: colors.strong,
    hour: textOn(fill, palette),
    day: textOn(fill, palette),
    field: colors.strong,
    checkbox: palette.ink,
    steps: palette.ink,
    card: palette.ink,
    other: colors.strong === colors.soft ? palette.ink : colors.strong,
  };
  return {
    fill,
    border:
      chosen && (kind === "primary" || kind === "hour" || kind === "day") ? chosen : drawn.border,
    radius: set.radius ?? drawn.radius,
    height: set.height ?? drawn.height,
    padding: set.padding ?? drawn.padding,
    text: {
      color: colorNamed(system, set.text?.color) ?? defaultText[kind],
      size: set.text?.size ?? drawn.text.size,
      weight: set.text?.weight ?? drawn.text.weight,
    },
  };
}
