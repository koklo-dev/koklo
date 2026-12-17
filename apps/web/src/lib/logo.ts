/**
 * An organization's logo, prepared in the browser (KO-103): shrunk to a small square picture that fits in the
 * organization's own row, with the colour of its mark taken from the picture ("it also sets the desktop's colours").
 */

/** Side of the stored picture in px: the mark is shown at most 64 px wide, so 128 px stays sharp on dense screens. */
export const LOGO_SIZE = 128;

/** The most characters the API keeps for a logo (`LOGO_MAX_LENGTH` of the contract). */
export const LOGO_MAX_LENGTH = 80_000;

/** The pictures a person may pick. */
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export const isLogoType = (type: string) => LOGO_TYPES.some((accepted) => accepted === type);

/** What the API keeps as a logo: a PNG, JPEG or WebP picture as a data URL, never a link. */
const LOGO_DATA_URL = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export const isLogoDataUrl = (value: string) =>
  value.length <= LOGO_MAX_LENGTH && LOGO_DATA_URL.test(value);

/** Pixels sampled to find the colour: the picture is drawn at this side first. */
const SAMPLE_SIDE = 16;
/** Above this relative luminance a colour is too pale to carry white text: it is darkened. */
const PALE = 0.8;

const channel = (value: number) => Math.round(value).toString(16).padStart(2, "0");

/**
 * The colour of a picture's mark: the average of its visible pixels (RGBA, 4 bytes each), darkened when it is too pale
 * to carry the white initial. Null for a picture with nothing visible in it.
 */
export function markColourOf(rgba: ArrayLike<number>): string | null {
  let red = 0;
  let green = 0;
  let blue = 0;
  let count = 0;
  for (let index = 0; index + 3 < rgba.length; index += 4) {
    if ((rgba[index + 3] ?? 0) < 128) continue;
    red += rgba[index] ?? 0;
    green += rgba[index + 1] ?? 0;
    blue += rgba[index + 2] ?? 0;
    count += 1;
  }
  if (count === 0) return null;
  let [r, g, b] = [red / count, green / count, blue / count] as const;
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (luminance > PALE) {
    const factor = 0.55;
    [r, g, b] = [r * factor, g * factor, b * factor];
  }
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

export interface PreparedLogo {
  /** A data URL, at most `LOGO_MAX_LENGTH` characters. */
  readonly logo: string;
  readonly logoColor: string | null;
}

/** A picture the browser cannot read, or that stays too heavy once shrunk. */
export class LogoRefused extends Error {
  override readonly name = "LogoRefused";
}

/** Draws the picture, cropped to a square, on a canvas of `side` px. */
function squareOf(bitmap: ImageBitmap, side: number, background?: string) {
  const canvas = document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new LogoRefused("No canvas");
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, side, side);
  }
  const crop = Math.min(bitmap.width, bitmap.height);
  context.drawImage(
    bitmap,
    (bitmap.width - crop) / 2,
    (bitmap.height - crop) / 2,
    crop,
    crop,
    0,
    0,
    side,
    side,
  );
  return { canvas, context };
}

/** Shrinks a picked file to the stored picture and finds its colour. */
export async function prepareLogo(file: Blob): Promise<PreparedLogo> {
  if (!isLogoType(file.type)) throw new LogoRefused(`Unsupported type ${file.type}`);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new LogoRefused("Unreadable picture");
  }
  try {
    const { canvas } = squareOf(bitmap, LOGO_SIZE);
    // WebP is the lightest where the browser writes it (the others answer with a PNG); a heavy PNG becomes a JPEG.
    const attempts = [
      () => canvas.toDataURL("image/webp", 0.85),
      () => canvas.toDataURL("image/png"),
      () => squareOf(bitmap, LOGO_SIZE, "#ffffff").canvas.toDataURL("image/jpeg", 0.8),
    ];
    let logo: string | undefined;
    for (const attempt of attempts) {
      const candidate = attempt();
      if (candidate.length <= LOGO_MAX_LENGTH) {
        logo = candidate;
        break;
      }
    }
    if (!logo) throw new LogoRefused("Too heavy");
    const sample = squareOf(bitmap, SAMPLE_SIDE);
    const pixels = sample.context.getImageData(0, 0, SAMPLE_SIDE, SAMPLE_SIDE).data;
    return { logo, logoColor: markColourOf(pixels) };
  } finally {
    bitmap.close();
  }
}
