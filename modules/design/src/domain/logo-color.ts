/**
 * The main colour of the client's logo (sprint 7 decision, KO-702): Koklo proposes the design system from it. The
 * screen keeps every logo as a PNG of 128 px (`shrinkLogo`), so this reads 8-bit PNGs (truecolour, with or without
 * alpha, or a palette), not interlaced; anything else gives no colour, and Koklo proposes from the idea alone. Pure
 * apart from the web `DecompressionStream` (Node and browsers), so it runs wherever the operation runs.
 */

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
/** A logo is small: more pixels than this is not one of ours (and would cost too much to read). */
const MAX_PIXELS = 1024 * 1024;

interface Pixels {
  readonly width: number;
  readonly height: number;
  /** RGBA, 4 bytes a pixel. */
  readonly rgba: Uint8Array;
}

function bytesOfDataUrl(url: string): Uint8Array | null {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
  if (!match?.[1]) return null;
  try {
    const binary = atob(match[1]);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const paeth = (a: number, b: number, c: number): number => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** The PNG's pixels as RGBA, or null for what this reader does not take. */
export async function decodePng(bytes: Uint8Array): Promise<Pixels | null> {
  if (bytes.length < 33 || SIGNATURE.some((byte, index) => bytes[index] !== byte)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = -1;
  let palette: Uint8Array | undefined;
  let alphas: Uint8Array | undefined;
  const parts: Uint8Array[] = [];
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (data.length !== length) return null;
    if (type === "IHDR") {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      const depth = data[8];
      colorType = data[9] ?? -1;
      const interlace = data[12];
      if (depth !== 8 || interlace !== 0 || ![2, 3, 6].includes(colorType)) return null;
      if (width === 0 || height === 0 || width * height > MAX_PIXELS) return null;
    } else if (type === "PLTE") {
      palette = data;
    } else if (type === "tRNS") {
      alphas = data;
    } else if (type === "IDAT") {
      parts.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  if (colorType < 0 || parts.length === 0 || (colorType === 3 && !palette)) return null;
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }
  let raw: Uint8Array;
  try {
    raw = await inflate(joined);
  } catch {
    return null;
  }
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 1;
  const stride = width * channels;
  if (raw.length < height * (stride + 1)) return null;
  const lines = new Uint8Array(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const source = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? (lines[y * stride + x - channels] ?? 0) : 0;
      const up = y > 0 ? (lines[(y - 1) * stride + x] ?? 0) : 0;
      const corner = x >= channels && y > 0 ? (lines[(y - 1) * stride + x - channels] ?? 0) : 0;
      const value = source[x] ?? 0;
      const predicted =
        filter === 0
          ? 0
          : filter === 1
            ? left
            : filter === 2
              ? up
              : filter === 3
                ? Math.floor((left + up) / 2)
                : filter === 4
                  ? paeth(left, up, corner)
                  : -1;
      if (predicted < 0) return null;
      lines[y * stride + x] = (value + predicted) & 0xff;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let index = 0; index < width * height; index += 1) {
    if (colorType === 3) {
      const entry = lines[index] ?? 0;
      rgba.set(
        [
          palette?.[entry * 3] ?? 0,
          palette?.[entry * 3 + 1] ?? 0,
          palette?.[entry * 3 + 2] ?? 0,
          alphas?.[entry] ?? 255,
        ],
        index * 4,
      );
    } else {
      const from = index * channels;
      rgba.set(
        [
          lines[from] ?? 0,
          lines[from + 1] ?? 0,
          lines[from + 2] ?? 0,
          channels === 4 ? (lines[from + 3] ?? 0) : 255,
        ],
        index * 4,
      );
    }
  }
  return { width, height, rgba };
}

const hex = (value: number) => Math.round(value).toString(16).padStart(2, "0").toUpperCase();

/**
 * The colour that marks the picture: the most frequent coloured shade among its visible pixels (transparent ones and
 * near-white backgrounds left out); for a logo with no colour at all, its most frequent dark or grey shade. Null for a
 * picture with nothing visible.
 */
export function mainColorOf(pixels: Pixels): string | null {
  const coloured = new Map<number, { count: number; r: number; g: number; b: number }>();
  const neutral = new Map<number, { count: number; r: number; g: number; b: number }>();
  const { rgba } = pixels;
  for (let index = 0; index < rgba.length; index += 4) {
    const r = rgba[index] ?? 0;
    const g = rgba[index + 1] ?? 0;
    const b = rgba[index + 2] ?? 0;
    const a = rgba[index + 3] ?? 0;
    if (a < 128) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (min > 235) continue;
    const lightness = (max + min) / 510;
    const saturation =
      max === min ? 0 : (max - min) / (lightness > 0.5 ? 510 - max - min : max + min);
    const bucket = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const into = saturation > 0.2 && lightness > 0.08 && lightness < 0.92 ? coloured : neutral;
    const held = into.get(bucket) ?? { count: 0, r: 0, g: 0, b: 0 };
    into.set(bucket, { count: held.count + 1, r: held.r + r, g: held.g + g, b: held.b + b });
  }
  const pick = coloured.size > 0 ? coloured : neutral;
  let best: { count: number; r: number; g: number; b: number } | undefined;
  for (const entry of pick.values()) if (!best || entry.count > best.count) best = entry;
  if (!best) return null;
  return `#${hex(best.r / best.count)}${hex(best.g / best.count)}${hex(best.b / best.count)}`;
}

/** The main colour of a logo kept as a data URL (`#4A2545`), or null when it cannot be read. */
export async function logoColorOf(logo: string | null | undefined): Promise<string | null> {
  if (!logo) return null;
  const bytes = bytesOfDataUrl(logo);
  if (!bytes) return null;
  const pixels = await decodePng(bytes);
  return pixels ? mainColorOf(pixels) : null;
}
