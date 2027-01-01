import { Icon } from "@koklo/ui";
import { type CSSProperties, useId } from "react";
import type { SupportId } from "../../domain/screens.ts";
import type { CheckRead } from "../../operations/check.ts";
import type { LayoutState } from "../render/layout-probe.tsx";
import { type Messages, supportName } from "./words.ts";

type StoredLine = NonNullable<CheckRead["check"]>["lines"][number];
type Item = NonNullable<StoredLine["items"]>[number];

/** An element of the mockup a line is about, for the canvas to outline on that support. */
export interface CheckTarget {
  readonly support: SupportId;
  readonly selector: string;
}

interface CardLine {
  readonly id: string;
  readonly status: "passed" | "warning" | "pending";
  readonly text: string;
  readonly targets: readonly CheckTarget[];
}

/** `[data-k="cta"]` as the card says it: `cta`; any other selector as it is written. */
const whereWord = (where: string) => /^\[data-k="(.+)"\]$/.exec(where)?.[1] ?? where;

const lower = (text: string) => text.toLocaleLowerCase();

const quoted = (m: Messages, items: readonly Item[]) =>
  items.map((item) => m["mockups.check.quoted"]({ text: item.value })).join(", ");

function charteItem(m: Messages, item: Item): string {
  const value = item.kind === "font" ? m["mockups.check.quoted"]({ text: item.value }) : item.value;
  if (!item.where || !item.support) return value;
  return m["mockups.check.item"]({
    value,
    where: whereWord(item.where),
    support: lower(supportName(m, item.support)),
  });
}

/** A stored line in the card's words. */
function storedLine(m: Messages, line: StoredLine): CardLine {
  const items = line.items ?? [];
  const targets = items.flatMap((item) =>
    item.where && item.support ? [{ support: item.support, selector: item.where }] : [],
  );
  const base = { id: line.id, status: line.status, targets };
  if (line.id === "charte") {
    return {
      ...base,
      text:
        line.status === "passed"
          ? m["mockups.check.charte"]()
          : m["mockups.check.charteOff"]({
              items: items.map((item) => charteItem(m, item)).join(", "),
            }),
    };
  }
  if (line.id === "nocharte") return { ...base, text: m["mockups.check.noCharte"]() };
  if (line.id.startsWith("criteria:")) {
    const feature = line.id.slice("criteria:".length);
    const count = line.count;
    if (!count) return { ...base, text: m["mockups.check.criteriaUnread"]({ feature }) };
    return {
      ...base,
      text:
        line.status === "passed"
          ? m["mockups.check.criteria"]({ feature, total: count.total })
          : m["mockups.check.criteriaMissing"]({
              feature,
              done: count.done,
              total: count.total,
              missing: items.map((item) => item.value).join(", "),
            }),
    };
  }
  if (line.id === "texts") {
    return {
      ...base,
      text:
        line.status === "passed"
          ? m["mockups.check.texts"]()
          : m["mockups.check.textsMissing"]({ count: items.length, items: quoted(m, items) }),
    };
  }
  if (line.id === "states") {
    const [only] = items;
    let text: string;
    if (line.status === "passed") text = m["mockups.check.states"]();
    else if (items.length === 1 && only?.kind === "message")
      text = m["mockups.check.messageMissing"]({ name: only.value });
    else if (items.length === 1 && only)
      text = m["mockups.check.stateMissing"]({ name: only.value });
    else text = m["mockups.check.statesMissing"]({ count: items.length, items: quoted(m, items) });
    return { ...base, text };
  }
  return { ...base, text: line.detail ?? line.id };
}

/** The measured line: texts cut or overlapping, on the supports drawn. */
function layoutLine(m: Messages, layout: LayoutState, supports: readonly SupportId[]): CardLine {
  const id = "layout";
  if (layout.kind === "measuring")
    return { id, status: "pending", text: m["mockups.check.measuring"](), targets: [] };
  if (layout.kind === "unavailable")
    return { id, status: "pending", text: m["mockups.check.unmeasured"](), targets: [] };
  const faults = layout.supports.flatMap((item) =>
    item.faults.map((fault) => ({ ...fault, support: item.support })),
  );
  if (faults.length === 0) {
    const [one] = supports;
    const text =
      supports.length === 1 && one
        ? m["mockups.check.layoutOn"]({ support: lower(supportName(m, one)) })
        : supports.length === 2
          ? m["mockups.check.layoutTwo"]()
          : m["mockups.check.layoutAll"]();
    return { id, status: "passed", text, targets: [] };
  }
  const names = faults.map((fault) =>
    m["mockups.check.fault"]({
      name: fault.key ?? m["mockups.check.quoted"]({ text: fault.text }),
      support: lower(supportName(m, fault.support)),
    }),
  );
  return {
    id,
    status: "warning",
    text: m["mockups.check.layoutFaults"]({
      count: faults.length,
      items: [...new Set(names)].join(", "),
    }),
    targets: faults.flatMap((fault) => [
      { support: fault.support, selector: fault.selector },
      ...(fault.other ? [{ support: fault.support, selector: fault.other.selector }] : []),
    ]),
  };
}

const ICON: Record<CardLine["status"], { name: string; color: string }> = {
  passed: { name: "check_circle", color: "var(--ko-green)" },
  warning: { name: "error", color: "var(--ko-amber-text)" },
  pending: { name: "pending", color: "var(--ko-muted)" },
};

const LINE: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: 9,
  margin: 0,
  fontSize: 14,
  lineHeight: "20px",
  borderRadius: 6,
  outlineOffset: 2,
};

/**
 * The card "Contrôle de Koklo" of the Agent tab (KO-803, board FinMaquettes): a green check per passed line, an orange
 * mark per warning, the stored lines of the revision with the measured one (texts cut or overlapping) before the states.
 * Hovering or focusing a line outlines on the canvas the elements it is about. A warning never blocks anything.
 */
export function CheckCard({
  check,
  layout,
  supports,
  onTargets,
  m,
}: {
  /** The revision's stored check; null for a revision saved before Koklo checked mockups. */
  check: CheckRead["check"];
  layout: LayoutState;
  /** The supports drawn, in order. */
  supports: readonly SupportId[];
  onTargets(targets: readonly CheckTarget[] | null): void;
  m: Messages;
}) {
  const title = useId();
  const stored = (check?.lines ?? []).map((line) => storedLine(m, line));
  const at = stored.findIndex((line) => line.id === "states");
  const measured = layoutLine(m, layout, supports);
  const lines =
    at === -1 ? [...stored, measured] : [...stored.slice(0, at), measured, ...stored.slice(at)];
  return (
    <section
      aria-labelledby={title}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 7,
        padding: "15px 12px 14px 16px",
        border: "1px solid var(--ko-border)",
        borderRadius: 14,
        background: "var(--ko-raised)",
      }}
    >
      <h2
        id={title}
        style={{ margin: "0 0 3px", fontSize: 15, fontWeight: 600, lineHeight: "20px" }}
      >
        {m["mockups.check.title"]()}
      </h2>
      {check === null ? (
        <p style={{ ...LINE, color: "var(--ko-muted)" }}>{m["mockups.check.unavailable"]()}</p>
      ) : null}
      <ul
        aria-label={m["mockups.check.title"]()}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 7,
          margin: 0,
          padding: 0,
          listStyle: "none",
        }}
      >
        {lines.map((line) => {
          const icon = ICON[line.status];
          const outlines = line.targets.length > 0;
          const show = () => onTargets(line.targets);
          const hide = () => onTargets(null);
          return (
            <li
              key={line.id}
              data-status={line.status}
              data-check={line.id}
              // A line about elements outlines them, with the pointer or the keyboard.
              {...(outlines
                ? {
                    tabIndex: 0,
                    onMouseEnter: show,
                    onMouseLeave: hide,
                    onFocus: show,
                    onBlur: hide,
                  }
                : {})}
              style={{ ...LINE, cursor: outlines ? "default" : undefined }}
            >
              <Icon
                name={icon.name}
                size={17}
                style={{ flex: "none", marginBlockStart: 2, color: icon.color }}
              />
              <span style={{ minInlineSize: 0, overflowWrap: "anywhere" }}>
                <span className="ko-visually-hidden">
                  {line.status === "passed"
                    ? m["mockups.check.passed"]()
                    : line.status === "warning"
                      ? m["mockups.check.warning"]()
                      : ""}
                </span>
                {line.text}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
