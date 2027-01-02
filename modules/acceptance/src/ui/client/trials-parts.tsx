import type { bindMessages } from "@koklo/kit";
import { Icon } from "@koklo/ui";
import type { CSSProperties } from "react";
import type { ClientTrialState } from "../../domain/trials.ts";
import type { acceptanceMessages } from "../../messages.ts";
import type { TrialsRead } from "../../operations/client-trials.ts";

export type Messages = ReturnType<typeof bindMessages<typeof acceptanceMessages>>;
export type TrialsGroup = TrialsRead["groups"][number];
export type ClientTrial = TrialsGroup["trials"][number];

// The boards' tokens (FinMarieEssais*, drawn as her `Avancement`); a module ships no stylesheet.
export const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  minBlockSize: "100%",
  padding: "34px clamp(16px, 4cqi, 40px) 24px",
};
/** The overview and a trial stop where the boards stop them, short of the window's end. */
export const NARROW: CSSProperties = { maxInlineSize: 880 };
export const H1: CSSProperties = {
  margin: 0,
  fontSize: 28,
  fontWeight: 600,
  letterSpacing: "-0.02em",
  lineHeight: 1.2,
};
export const H2: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600 };
export const MUTED: CSSProperties = { margin: 0, color: "var(--ko-muted)" };
export const STRONG: CSSProperties = { fontWeight: 600 };
export const ROW: CSSProperties = { display: "flex", alignItems: "center", gap: 12 };
export const BOX: CSSProperties = {
  margin: 0,
  padding: 0,
  listStyle: "none",
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
  overflow: "hidden",
};
const ROUND_BUTTON: CSSProperties = {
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

/** The colour a trial's or a group's state is said in: green when it works, blue once her return left, else the text's. */
export function stateColor(state: ClientTrialState | TrialsGroup["state"]): string {
  if (state === "works" || state === "idea_sent" || state === "done") return "var(--ko-green-text)";
  if (state === "returned") return "var(--ko-blue-text)";
  return "var(--ko-text)";
}

/** A trial's state in her words and its colour (`Ça marche · idée envoyée`, `Retour envoyé`, `À rejouer`, `À faire`). */
export function TrialStateWord({ state, m }: { state: ClientTrialState; m: Messages }) {
  return (
    <strong style={{ ...STRONG, fontSize: 14, color: stateColor(state) }}>
      {m["acceptance.client.trialState"]({ state })}
    </strong>
  );
}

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

/** "Un mot pas clair ?": opens Koklo, who explains in her words what the page says (as on her other pages, KO-308). */
export function UnclearButton({ m, onAsk }: { m: Messages; onAsk(): void }) {
  return (
    <button type="button" style={KOKLO_LINK} onClick={onAsk}>
      <Icon name="auto_awesome" size={18} />
      {m["acceptance.client.unclear"]()}
    </button>
  );
}

/** `recette.salon-lumiere.fr`: an address as she reads it, without its protocol nor a trailing slash. */
export const shownAddress = (url: string): string =>
  url.replace(/^https?:\/\//i, "").replace(/\/$/, "");

/** Typing in a field, or holding a modifier: the keys are her words, not a move. */
export const typing = (event: KeyboardEvent): boolean => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return true;
  const target = event.target as HTMLElement | null;
  if (!target) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
    target.closest('[role="dialog"], [role="alertdialog"]') !== null
  );
};
