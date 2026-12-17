import { z } from "zod";

/**
 * An organization's address (`koklo.app/atelier-lumiere`, KO-103): lowercase letters, digits and single hyphens, never
 * at either end. The screen suggests one from the name, the API checks it, the same rules on both sides.
 */
export const SLUG_MIN = 2;
export const SLUG_MAX = 40;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Words that belong to the application's own routes: nobody gets them as an address. */
const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "api",
  "app",
  "admin",
  "assets",
  "dev",
  "docs",
  "login",
  "mcp",
  "rpc",
  "settings",
  "static",
  "status",
  "www",
]);

export const isReservedSlug = (slug: string) => RESERVED_SLUGS.has(slug);

/** Whether `slug` is well-formed (length and characters); a reserved word is well-formed but never free. */
export const isValidSlug = (slug: string) =>
  slug.length >= SLUG_MIN && slug.length <= SLUG_MAX && SLUG_PATTERN.test(slug);

export const slugSchema = z
  .string()
  .min(SLUG_MIN)
  .max(SLUG_MAX)
  .regex(SLUG_PATTERN)
  .refine((slug) => !isReservedSlug(slug));

/** The address a name suggests: accents dropped, anything else that is not a letter or a digit becomes a hyphen. */
export function slugFromName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/, "");
}

/**
 * What the person types in the address field, tidied while she types: lowercase, accents dropped, forbidden characters
 * and doubled hyphens removed. A trailing hyphen stays, since the next letter follows.
 */
export function slugFromTyping(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+/, "")
    .slice(0, SLUG_MAX);
}

/** The place of a time zone (`Europe/Paris` gives `paris`, `America/Port-au-Prince` gives `port-au-prince`). */
export function cityOfTimeZone(timeZone: string): string {
  return slugFromName((timeZone.split("/").pop() ?? "").replaceAll("_", " "));
}
