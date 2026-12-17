/**
 * The colours an email wears: the organization's when it has chosen some, Koklo's otherwise. Email clients ignore
 * stylesheets and custom properties, so everything is a plain hex value written inline by the templates.
 */
export interface MailBrand {
  /** The accent: the button, the code and the top rule. A `#rrggbb` colour. */
  readonly color: string;
  /** The text on the accent, black or white, whichever reads better. */
  readonly onColor: string;
}

const HEX = /^#[0-9a-f]{6}$/i;

/** Relative luminance of a `#rrggbb` colour (WCAG 2.2). */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The text colour with the stronger contrast on `hex`: night on light accents, white on dark ones. */
export function readableOn(hex: string): string {
  const night = "#16112b";
  const white = "#ffffff";
  const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const background = luminance(hex);
  return contrast(background, luminance(night)) >= contrast(background, luminance(white))
    ? night
    : white;
}

export function brandOf(color: string): MailBrand {
  return { color, onColor: readableOn(color) };
}

/** Koklo's royal violet (brand/README.md): the colour of every email whose organization has none. */
export const KOKLO_BRAND: MailBrand = brandOf("#4a2bb8");

/**
 * The organization's colours, when they exist. Until the organization settings (sprint 12) have a field of their own,
 * the accent is the `brandColor` of the organization's JSON `metadata`; anything that is not `#rrggbb` is ignored.
 */
export function brandOfOrganization(metadata: string | null | undefined): MailBrand {
  if (!metadata) return KOKLO_BRAND;
  try {
    const color = (JSON.parse(metadata) as { brandColor?: unknown } | null)?.brandColor;
    return typeof color === "string" && HEX.test(color)
      ? brandOf(color.toLowerCase())
      : KOKLO_BRAND;
  } catch {
    return KOKLO_BRAND;
  }
}
