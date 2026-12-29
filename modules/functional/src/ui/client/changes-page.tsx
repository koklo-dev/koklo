import { Icon, useFormat } from "@koklo/ui";
import type { CSSProperties } from "react";
import { BOX, H1, LEAD, type Messages, MUTED, PAGE, ROW, STRONG } from "./parts.tsx";
import { SignBanner } from "./sign-parts.tsx";
import type { ChangeCard, ClientSpec, WhatChanges } from "./use-client-spec.ts";

// The board's tokens (FinMarieCeQuiChange); a module ships no stylesheet.
const SAFE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  margin: 0,
  padding: "14px 20px 14px 24px",
  borderRadius: 16,
  background: "var(--ko-chip)",
  fontSize: 15,
  lineHeight: 1.45,
};
const CARD: CSSProperties = {
  display: "grid",
  gap: 6,
  padding: "18px 20px 20px",
  borderBlockEnd: "1px solid var(--ko-border)",
  marginBlockEnd: -1,
};
const KIND: CSSProperties = { ...STRONG, fontSize: 13 };
const LINK: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 2,
  padding: 0,
  border: 0,
  background: "transparent",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 14,
  fontWeight: 600,
  cursor: "pointer",
};

/** "Nouveau" in green, "Modifié" in orange (the Changes tab's colours, KO-607). */
const KINDS = {
  new: { label: "functional.changes.new", color: "var(--ko-green-text)" },
  modified: { label: "functional.changes.modified", color: "var(--ko-amber-text)" },
} as const satisfies Record<ChangeCard["kind"], { label: keyof Messages; color: string }>;

/** "À valider" in her ink, "Validé" in green, "Changement demandé" in blue. */
const STATES = {
  to_validate: { label: "functional.clientState.toValidate", color: "var(--ko-text)" },
  validated: { label: "functional.clientState.validated", color: "var(--ko-green-text)" },
  change_requested: {
    label: "functional.clientState.changeRequested",
    color: "var(--ko-blue-text)",
  },
} as const satisfies Record<ChangeCard["state"], { label: keyof Messages; color: string }>;

/** The group's first word, as the board's links name the group. */
const shortOf = (title: string): string => title.trim().split(/\s+/)[0] ?? title;

/** The lead: how many changes, how many she validated, how many wait for her. */
export const changesLead = (changes: WhatChanges, m: Messages): string =>
  changes.total === 0
    ? m["functional.changes.leadNone"]()
    : m["functional.changes.lead"]({
        total: changes.total,
        validated: changes.validated,
        waiting: changes.total - changes.validated,
      });

/**
 * What changes in her next version (KO-608, boards FinMarieCeQuiChange, FinMarieCeQuiChangeSombre): once a version is
 * handed to her after one she signed, how many changes it brings and how many wait for her, that her site (or the
 * version she signed) does not move, then one card per change: new or modified, its title and what it does in her words
 * (a modification shows the new text and what it replaces), where it is (her request, a new group, its group), a link
 * to it in its group and its state. She validates it, or asks for a change, from its page. Once every change is
 * validated and she may sign, the signing banner of KO-605.
 */
export function ChangesPage({
  spec,
  changes,
  onOpen,
  onSign,
  m,
}: {
  spec: ClientSpec;
  changes: WhatChanges;
  /** Opens the change's page: its group and its place there, from 1. */
  onOpen(group: string, feature: number): void;
  onSign(): void;
  m: Messages;
}) {
  const format = useFormat();
  const allDone = changes.validated === changes.total;
  return (
    <div style={{ ...PAGE, gap: 16 }}>
      <div style={{ display: "grid", gap: 8 }}>
        <h1 style={H1}>{m["functional.changes.title"]()}</h1>
        <p style={LEAD}>{changesLead(changes, m)}</p>
      </div>
      {allDone && (spec.canSign || spec.signature) ? (
        <SignBanner spec={spec} onSign={onSign} m={m} />
      ) : null}
      <p style={SAFE}>
        <Icon name="verified_user" size={20} style={{ color: "var(--ko-muted)", flex: "none" }} />
        <span>
          {changes.live ? m["functional.changes.safeLive"]() : m["functional.changes.safeSigned"]()}
        </span>
      </p>
      {changes.changes.length > 0 ? (
        <ul style={BOX} aria-label={m["functional.changes.list"]()}>
          {changes.changes.map((card) => {
            const kind = KINDS[card.kind];
            const state = STATES[card.state];
            const where =
              card.where === "requested" && card.requestedAt
                ? m["functional.changes.requested"]({
                    date: format.date(card.requestedAt, { day: "numeric", month: "short" }),
                    group: card.group.title,
                  })
                : card.where === "new_group"
                  ? m["functional.changes.newGroup"]()
                  : m["functional.changes.inGroup"]({ group: card.group.title });
            return (
              <li key={`${card.group.id}/${card.feature}`} style={CARD}>
                <div style={{ ...ROW, justifyContent: "space-between", gap: 16 }}>
                  <span style={{ ...KIND, color: kind.color }}>{m[kind.label]()}</span>
                  <strong style={{ ...STRONG, fontSize: 14, color: state.color }}>
                    {m[state.label]()}
                  </strong>
                </div>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600, lineHeight: 1.35 }}>
                  {card.title}
                </h2>
                {card.text ? (
                  <p style={{ ...MUTED, fontSize: 15, lineHeight: 1.5 }}>
                    {card.instead
                      ? m["functional.changes.instead"]({ text: card.text, instead: card.instead })
                      : card.text}
                  </p>
                ) : null}
                <div style={{ ...ROW, gap: 24, marginBlockStart: 6 }}>
                  <span style={{ ...MUTED, fontSize: 14 }}>{where}</span>
                  <button
                    type="button"
                    style={LINK}
                    aria-label={`${m["functional.changes.see"]({ group: card.group.title })}, ${card.title}`}
                    onClick={() => onOpen(card.group.id, card.feature)}
                  >
                    {m["functional.changes.see"]({ group: shortOf(card.group.title) })}
                    <Icon name="chevron_right" size={18} directional />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
