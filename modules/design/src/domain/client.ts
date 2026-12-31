/**
 * The client's side of the design system (KO-703): where "La charte" stands for her and the words she types. Pure: the
 * operations read the spec and the requests, these functions decide.
 */
import {
  byNumber,
  type DesignSystem,
  type Journey,
  liveScreens,
  type Screen,
  type ScreenState,
  type Steps,
} from "./spec.ts";

/** Where "La charte" stands for her: to validate, validated, or a change she asked for that waits for the team. */
export const CLIENT_SYSTEM_STATES = ["to_validate", "validated", "change_requested"] as const;
export type ClientSystemState = (typeof CLIENT_SYSTEM_STATES)[number];

/** The design system is with her: accepted by the team and sent to her, not validated yet. */
export const withClient = (system: DesignSystem | undefined): system is DesignSystem =>
  system?.state === "accepted" && system.sent !== undefined;

/** She reads it once it was sent to her: with her, or validated by her. */
export const sharedWithClient = (system: DesignSystem | undefined): system is DesignSystem =>
  system !== undefined &&
  ((system.state === "accepted" && system.sent !== undefined) ||
    (system.state === "validated" && system.validated !== undefined));

/** Her state of the design system, from the spec and whether a request of hers waits for the team. */
export function clientSystemState(system: DesignSystem, waiting: boolean): ClientSystemState {
  if (system.state === "validated") return "validated";
  return waiting ? "change_requested" : "to_validate";
}

const UNWANTED =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed here
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028\u2029\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Her change request as stored and shown: the text as written, with its line breaks; control characters other than the
 * new line are dropped, and so are the invisible direction and zero-width characters that can reorder or hide what a
 * person reads; the ends are trimmed. Plain text, shown as plain text (the Functional spec's rule, KO-508).
 */
export function cleanChangeText(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").replace(UNWANTED, "").trim();
}

/** Whether French elides before the agency's name: `l’équipe d’Atelier Lumière`. */
export const elisionOf = (name: string): "yes" | "no" =>
  /^[aeiouyhàâäéèêëîïôöùûü]/i.test(name.trim()) ? "yes" : "no";

/**
 * A screen as she reads it (KO-710, board FinMarieEcrans): `Validé` once she validated it, `À valider` while it waits
 * for her opinion, `Pas encore prêt` before (proposed, to draw, drawn and with the team).
 */
export const CLIENT_SCREEN_STATES = ["validated", "to_validate", "not_ready"] as const;
export type ClientScreenState = (typeof CLIENT_SCREEN_STATES)[number];

export const clientScreenStateOf = (state: ScreenState): ClientScreenState =>
  state === "validated" ? "validated" : state === "with_client" ? "to_validate" : "not_ready";

/** She reads her screens once the team validated their list (KO-707: the list is then `accepted`, or `validated`). */
export const screensSharedWithClient = (list: Steps | undefined): boolean =>
  list?.state === "accepted" || list?.state === "validated";

export interface ClientScreen {
  readonly id: string;
  readonly title: string;
  readonly purpose: string;
  readonly state: ClientScreenState;
}

export interface ClientJourney {
  /** Null for the screens of no journey, last. */
  readonly id: string | null;
  readonly title: string;
  readonly screens: readonly ClientScreen[];
}

/**
 * Her screens by journey (board FinMarieEcrans): the journeys in their order, each with its live screens in the
 * journey's order (then by number for one it does not list), the journeys without a screen left out; the screens of no
 * journey (or of one that is gone) come last. Set-aside screens are never hers.
 */
export function clientJourneysOf(
  journeys: readonly Journey[],
  screens: readonly Screen[],
): ClientJourney[] {
  const live = liveScreens(screens);
  const ordered = [...journeys].sort((a, b) => a.position - b.position || byNumber(a.id, b.id));
  const known = new Set(ordered.map((journey) => journey.id));
  const out = (screen: Screen): ClientScreen => ({
    id: screen.id,
    title: screen.title,
    purpose: screen.purpose,
    state: clientScreenStateOf(screen.state),
  });
  const rankIn = (journey: Journey, id: string) => {
    const at = journey.screens.indexOf(id);
    return at === -1 ? Number.MAX_SAFE_INTEGER : at;
  };
  const groups: ClientJourney[] = ordered.flatMap((journey) => {
    const mine = live
      .filter((screen) => screen.journey === journey.id)
      .sort((a, b) => rankIn(journey, a.id) - rankIn(journey, b.id) || byNumber(a.id, b.id));
    return mine.length > 0
      ? [{ id: journey.id, title: journey.title, screens: mine.map(out) }]
      : [];
  });
  const loose = live.filter((screen) => screen.journey === null || !known.has(screen.journey));
  return loose.length > 0 ? [...groups, { id: null, title: "", screens: loose.map(out) }] : groups;
}
