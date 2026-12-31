import { bindMessages } from "@koklo/kit";
import type { ClientScreenState, ClientSystemState } from "../../domain/client.ts";
import { designMessages } from "../../messages.ts";

export type Messages = ReturnType<typeof bindMessages<typeof designMessages>>;

export const messagesFor = (locale: string): Messages => bindMessages(designMessages, locale);

/** `À valider` (amber), "Validée" (green), "Changement demandé" (blue): "La charte" for her, and its colour. */
export const CLIENT_STATES = {
  to_validate: {
    label: "design.clientState.toValidate",
    short: "design.clientState.toValidateShort",
    color: "var(--ko-amber-text)",
  },
  validated: {
    label: "design.clientState.validated",
    short: "design.clientState.validatedShort",
    color: "var(--ko-green-text)",
  },
  change_requested: {
    label: "design.clientState.changeRequested",
    short: "design.clientState.changeRequestedShort",
    color: "var(--ko-blue-text)",
  },
} as const satisfies Record<
  ClientSystemState,
  { label: keyof Messages; short: keyof Messages; color: string }
>;

/** `Validé` (green), `À valider` (amber), `Pas encore prêt` (grey): a screen for her (KO-710, board FinMarieEcrans). */
export const CLIENT_SCREEN_LOOKS = {
  validated: { label: "design.clientScreenState.validated", color: "var(--ko-green-text)" },
  to_validate: { label: "design.clientScreenState.toValidate", color: "var(--ko-amber-text)" },
  not_ready: { label: "design.clientScreenState.notReady", color: "var(--ko-muted)" },
} as const satisfies Record<ClientScreenState, { label: keyof Messages; color: string }>;

/** A screen she may open: drawn and sent to her, or validated. One not ready does not open. */
export const opensForClient = (state: ClientScreenState): boolean => state !== "not_ready";
