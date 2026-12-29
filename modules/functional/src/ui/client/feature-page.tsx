import { type CSSProperties, useEffect } from "react";
import {
  BOX,
  H1,
  H2,
  type Messages,
  MUTED,
  NARROW,
  RequestChangeButton,
  ROW,
  RoundButton,
  UnclearButton,
} from "./parts.tsx";
import type { ClientGroup } from "./use-client-spec.ts";

const LINE: CSSProperties = {
  display: "flex",
  alignItems: "baseline",
  gap: 20,
  minBlockSize: 46.5,
  boxSizing: "border-box",
  padding: "11.75px 18px",
  borderBlockEnd: "1px solid var(--ko-border)",
  marginBlockEnd: -1,
  fontSize: 15,
  lineHeight: 1.45,
};

/** Typing in a field, or holding a modifier: the keys are her words, not a move. */
const typing = (event: KeyboardEvent): boolean => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return true;
  const target = event.target as HTMLElement | null;
  if (!target) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
    target.closest('[role="dialog"], [role="alertdialog"]') !== null
  );
};

/**
 * A feature as the client reads it (board FinMarieFonctionnalite): where it stands in its group, the previous and next
 * features (keys k and j), its title and summary, then what must work, numbered from 1 (the agency's numbers are not
 * hers), "Demander un changement" (KO-508) and "Un mot pas clair ?".
 */
export function FeaturePage({
  group,
  index,
  canRequest,
  onBack,
  onOpen,
  onAsk,
  onRequestChange,
  m,
}: {
  group: ClientGroup;
  /** Its place in the group, from 0. */
  index: number;
  /** She may ask for a change (KO-508): the version waits for her. */
  canRequest: boolean;
  onBack(): void;
  onOpen(index: number): void;
  onAsk(): void;
  onRequestChange?: () => void;
  m: Messages;
}) {
  const feature = group.features[index];
  const previous = index > 0 ? index - 1 : null;
  const next = index < group.features.length - 1 ? index + 1 : null;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (typing(event)) return;
      if (event.key === "k" && previous !== null) onOpen(previous);
      if (event.key === "j" && next !== null) onOpen(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previous, next, onOpen]);
  if (!feature) return null;
  return (
    <div style={{ ...NARROW, gap: 0, maxInlineSize: 960 }}>
      <div style={{ ...ROW, marginBlockStart: -2 }}>
        <RoundButton
          icon="chevron_left"
          directional
          label={m["functional.client.backTo"]({ page: group.title })}
          onClick={onBack}
        />
        <span style={{ ...MUTED, fontSize: 14, flex: "1 1 200px" }}>
          {m["functional.client.position"]({
            index: index + 1,
            total: group.features.length,
            group: group.title,
          })}
        </span>
        <RoundButton
          icon="keyboard_arrow_up"
          label={m["functional.client.previous"]()}
          shortcut="k"
          disabled={previous === null}
          onClick={() => previous !== null && onOpen(previous)}
        />
        <RoundButton
          icon="keyboard_arrow_down"
          label={m["functional.client.next"]()}
          shortcut="j"
          disabled={next === null}
          onClick={() => next !== null && onOpen(next)}
        />
      </div>
      <h1 style={{ ...H1, fontSize: 30, marginBlockStart: 28 }}>{feature.title}</h1>
      {feature.summary ? (
        <p style={{ ...MUTED, fontSize: 17, lineHeight: 1.5, marginBlockStart: 10 }}>
          {feature.summary}
        </p>
      ) : null}
      <h2 style={{ ...H2, marginBlockStart: 26 }}>{m["functional.client.mustWork"]()}</h2>
      <p style={{ ...MUTED, fontSize: 14, marginBlockStart: 6 }}>
        {m["functional.client.mustWorkNote"]()}
      </p>
      {feature.criteria.length > 0 ? (
        <ol style={{ ...BOX, marginBlockStart: 12 }} aria-label={m["functional.client.criteria"]()}>
          {feature.criteria.map((text, at) => (
            // Two criteria may read the same: the place is the key, and the list never reorders here.
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of criteria
            <li key={at} style={LINE}>
              <span aria-hidden="true" style={{ ...MUTED, fontSize: 14, minInlineSize: 12 }}>
                {at + 1}
              </span>
              <span>{text}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p style={{ ...MUTED, marginBlockStart: 12 }}>{m["functional.client.noCriteria"]()}</p>
      )}
      <div style={{ ...ROW, marginBlockStart: 20, paddingInlineEnd: 14 }}>
        {canRequest ? <RequestChangeButton m={m} outlined onRequest={onRequestChange} /> : null}
        <span style={{ marginInlineStart: "auto" }}>
          <UnclearButton m={m} onAsk={onAsk} />
        </span>
      </div>
    </div>
  );
}
