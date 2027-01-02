/**
 * The client's returns (sprint 10, KO-1006), pure: her words and the capture she joins, checked before they are kept.
 */

/** Her words on a return, 2000 characters at most (sprint 10 data). */
export const WORDS_MAX = 2000;

/** A capture joined to a return: PNG or JPEG, 2 MB at most (kept apart from the return, as the screen captures). */
export const CAPTURE_MAX_BYTES = 2 * 1024 * 1024;
export const CAPTURE_TYPES = ["image/png", "image/jpeg"] as const;
export type CaptureType = (typeof CAPTURE_TYPES)[number];
/**
 * The longest base64 read as a capture: twice the limit, so that a capture a little too large (3 MB) is refused with the
 * limit in her words (`acceptance.error.captureTooLarge`) rather than as an invalid input.
 */
export const CAPTURE_CHARS_MAX = Math.ceil((2 * CAPTURE_MAX_BYTES * 4) / 3) + 1024;

/** A capture's size in bytes from its base64, and the type its first bytes say (PNG, JPEG, or neither). */
export function captureOf(base64: string): {
  readonly bytes: number;
  readonly type: CaptureType | null;
} {
  const clean = base64.replace(/\s+/g, "");
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const type = clean.startsWith("iVBORw0KGgo")
    ? "image/png"
    : clean.startsWith("/9j/")
      ? "image/jpeg"
      : null;
  return { bytes: Math.max(0, Math.floor((clean.length * 3) / 4) - padding), type };
}

/** What is wrong with a capture, if anything: too large, or not the PNG or JPEG it says it is. */
export function captureProblem(capture: {
  readonly type: CaptureType;
  readonly data: string;
}): "tooLarge" | "notImage" | null {
  const found = captureOf(capture.data);
  if (found.bytes > CAPTURE_MAX_BYTES) return "tooLarge";
  return found.type === capture.type ? null : "notImage";
}

/** Two letters for her avatar (`ML` for Marie Lefèvre): her first and last names' initials, else her first two letters. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const first = words[0] ?? "";
  const last = words.length > 1 ? (words.at(-1) ?? "") : "";
  return (last ? `${first.charAt(0)}${last.charAt(0)}` : first.slice(0, 2)).toLocaleUpperCase();
}
