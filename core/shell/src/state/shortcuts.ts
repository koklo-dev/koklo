/**
 * "Koklo beside" (KO-209) is ⌘⇧L on macOS and Ctrl+Shift+L elsewhere. It avoids ⌘⌥J (the browser's developer tools)
 * and Ctrl+Alt (AltGr on many keyboards, VoiceOver's own modifier), and the shell's ⌘K, ⌘J, ⌘, and Ctrl+`.
 */
export type Platform = "mac" | "other";

export const BESIDE_SHORTCUT: Record<Platform, string> = {
  mac: "Meta+Shift+L",
  other: "Control+Shift+L",
};

export function platformOf(): Platform {
  if (typeof navigator === "undefined") return "other";
  const hint = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  return /mac|iphone|ipad/i.test(hint?.platform ?? navigator.platform ?? "") ? "mac" : "other";
}

/** Whether the key press is the "Koklo beside" chord: ⌘ or Ctrl with Shift, never Alt, matched on the key itself. */
export function isBesideChord(event: KeyboardEvent): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    event.shiftKey &&
    !event.altKey &&
    !event.repeat &&
    event.key.toLowerCase() === "l"
  );
}

/** A field, or anything the person types in: the chord is left to it. */
export function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest("input, textarea, select, [contenteditable='true']") !== null
  );
}
