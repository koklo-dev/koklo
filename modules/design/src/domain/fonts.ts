/**
 * The fonts Koklo may propose (KO-702): free fonts only, under the SIL Open Font License, that the client's site can
 * serve itself (no font service, no licence to buy). Each one with the fallback the boards give it. Koklo picks from
 * this list; a font that is not on it is refused, so nothing proposed ever needs a paid licence.
 */
export const FREE_FONTS = [
  { name: "Fraunces", fallback: "Georgia" },
  { name: "Playfair Display", fallback: "Georgia" },
  { name: "Lora", fallback: "Georgia" },
  { name: "Source Serif 4", fallback: "Georgia" },
  { name: "Libre Baskerville", fallback: "Georgia" },
  { name: "EB Garamond", fallback: "Georgia" },
  { name: "Cormorant Garamond", fallback: "Georgia" },
  { name: "Merriweather", fallback: "Georgia" },
  { name: "DM Serif Display", fallback: "Georgia" },
  { name: "Inter", fallback: "system-ui" },
  { name: "Instrument Sans", fallback: "system-ui" },
  { name: "DM Sans", fallback: "system-ui" },
  { name: "Work Sans", fallback: "system-ui" },
  { name: "Manrope", fallback: "system-ui" },
  { name: "Nunito Sans", fallback: "system-ui" },
  { name: "Source Sans 3", fallback: "system-ui" },
  { name: "IBM Plex Sans", fallback: "system-ui" },
  { name: "Space Grotesk", fallback: "system-ui" },
  { name: "Outfit", fallback: "system-ui" },
  { name: "Rubik", fallback: "system-ui" },
  { name: "Karla", fallback: "system-ui" },
  { name: "Montserrat", fallback: "system-ui" },
] as const;

export type FreeFont = (typeof FREE_FONTS)[number];

const folded = (name: string) => name.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

/** The free font of that name, case and spaces aside; undefined for a font that is not on the list. */
export const freeFontOf = (name: string): FreeFont | undefined =>
  FREE_FONTS.find((font) => folded(font.name) === folded(name));
