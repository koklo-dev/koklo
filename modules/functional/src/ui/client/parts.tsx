import { bindMessages } from "@koklo/kit";
import { Button, Icon } from "@koklo/ui";
import type { CSSProperties, ReactNode } from "react";
import type { ClientGroupState } from "../../domain/client.ts";
import { functionalMessages } from "../../messages.ts";

export type Messages = ReturnType<typeof bindMessages<typeof functionalMessages>>;

export const messagesFor = (locale: string): Messages => bindMessages(functionalMessages, locale);

/** "Validé" (green), "À valider" (amber), "Changement demandé" (blue): a group's state for her, and its colour. */
export const CLIENT_STATES = {
  to_validate: {
    label: "functional.clientState.toValidate",
    short: "functional.clientState.toValidateShort",
    color: "var(--ko-amber-text)",
  },
  validated: {
    label: "functional.clientState.validated",
    short: "functional.clientState.validatedShort",
    color: "var(--ko-green-text)",
  },
  change_requested: {
    label: "functional.clientState.changeRequested",
    short: "functional.clientState.changeRequestedShort",
    color: "var(--ko-blue-text)",
  },
} as const satisfies Record<
  ClientGroupState,
  { label: keyof Messages; short: keyof Messages; color: string }
>;

// The screens' own layout, from the boards' tokens (a module ships no stylesheet).
export const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 16,
  minBlockSize: "100%",
  padding: "34px clamp(16px, 4cqi, 40px) 24px",
};
/** The group and feature pages stop where the boards stop them, short of the window's end. */
export const NARROW: CSSProperties = { ...PAGE, maxInlineSize: 1040 };
export const MUTED: CSSProperties = { margin: 0, color: "var(--ko-muted)" };
export const ROW: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  flexWrap: "wrap",
};
export const H1: CSSProperties = {
  margin: 0,
  fontSize: 28,
  fontWeight: 600,
  letterSpacing: "-0.02em",
  lineHeight: 1.2,
};
export const H2: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600 };
export const STRONG: CSSProperties = { fontWeight: 600 };
export const LEAD: CSSProperties = { margin: 0, fontSize: 15, color: "var(--ko-muted)" };
export const ELLIPSIS: CSSProperties = {
  minInlineSize: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};
export const BOX: CSSProperties = {
  margin: 0,
  padding: 0,
  listStyle: "none",
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
  overflow: "hidden",
};
export const FIT: CSSProperties = { containerType: "inline-size" };
export const ROUND_BUTTON: CSSProperties = {
  flex: "none",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  inlineSize: 40,
  blockSize: 40,
  padding: 0,
  border: "1px solid var(--ko-border)",
  borderRadius: 20,
  background: "transparent",
  color: "var(--ko-text)",
  cursor: "pointer",
};
const KOKLO_LINK: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "8px 4px",
  border: 0,
  background: "transparent",
  color: "var(--ko-koklo-text)",
  font: "inherit",
  fontSize: 15,
  fontWeight: 600,
  cursor: "pointer",
};

/** A round button with one icon (back, previous, next). */
export function RoundButton({
  icon,
  label,
  onClick,
  disabled,
  directional,
  shortcut,
}: {
  icon: string;
  label: string;
  onClick(): void;
  disabled?: boolean;
  directional?: boolean;
  shortcut?: string;
}) {
  return (
    <button
      type="button"
      style={{ ...ROUND_BUTTON, ...(disabled ? { opacity: 0.45, cursor: "default" } : {}) }}
      aria-label={label}
      title={label}
      disabled={disabled}
      aria-keyshortcuts={shortcut}
      onClick={onClick}
    >
      <Icon name={icon} {...(directional ? { directional: true } : {})} />
    </button>
  );
}

/** "Un mot pas clair ?": opens Koklo, who explains in her words what the page says (KO-308). */
export function UnclearButton({ m, onAsk }: { m: Messages; onAsk(): void }) {
  return (
    <button type="button" style={KOKLO_LINK} onClick={onAsk}>
      <Icon name="auto_awesome" size={18} />
      {m["functional.client.unclear"]()}
    </button>
  );
}

/** The state of a group in its colour, as a word ("Validé"). */
export function StateWord({
  state,
  m,
  children,
}: {
  state: ClientGroupState;
  m: Messages;
  children?: ReactNode;
}) {
  const look = CLIENT_STATES[state];
  return (
    <strong style={{ ...STRONG, fontSize: 14, color: look.color }}>
      {children ?? m[look.label]()}
    </strong>
  );
}

/**
 * "Demander un changement" on a group or a feature (KO-508). The change request (its dialog and
 * `functional.requestChange`) comes with KO-508: until it lands the button is not drawn, so nobody presses a button that
 * sends nothing. KO-508 sets `CHANGE_REQUESTS` and gives the button its dialog; the screens already place it where
 * the boards draw it.
 */
export const CHANGE_REQUESTS = false;

export function RequestChangeButton({
  m,
  outlined = false,
  onRequest,
}: {
  m: Messages;
  /** The feature page draws it outlined; the group page as a text action beside "Valider ce groupe". */
  outlined?: boolean;
  onRequest?: (() => void) | undefined;
}) {
  if (!CHANGE_REQUESTS || !onRequest) return null;
  return (
    <Button variant={outlined ? "secondary" : "quiet"} onClick={onRequest}>
      {m["functional.client.requestChange"]()}
    </Button>
  );
}
