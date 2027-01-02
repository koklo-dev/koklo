import { Button, Icon, Pagination, paginate, SearchField, Table, useFormat } from "@koklo/ui";
import { type CSSProperties, useEffect, useState } from "react";
import type { ProgressRead } from "../../operations/progress.ts";
import {
  BOX,
  H1,
  H2,
  leadOf,
  type Messages,
  MUTED,
  NARROW,
  type ProgressGroup,
  ReadinessWord,
  ReadyBar,
  ROW,
  RoundButton,
  STRONG,
  stepsOf,
  UnclearButton,
} from "./progress-parts.tsx";

const STEPS: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
  gap: "12px 12px",
  margin: 0,
  padding: "16px 18px 16px",
  listStyle: "none",
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
};
const STEP_BAR = { blockSize: 5, borderRadius: 3, marginBlockEnd: 9 } as const;
/** The boards' engine tables: their head in regular weight, set in by two more pixels. */
const HEAD_WORD: CSSProperties = { fontWeight: 400, paddingInlineStart: 2 };
const head = (word: string) => <span style={HEAD_WORD}>{word}</span>;
const CELL_LINE: CSSProperties = { display: "block", fontSize: 14, color: "var(--ko-muted)" };
const CHEVRON = (
  <Icon
    name="chevron_right"
    size={20}
    directional
    style={{ display: "block", color: "var(--ko-muted)" }}
  />
);

/** A step's bar, glyph and words by where it stands: done green with a check, current black, to come grey. */
const STEP_LOOK = {
  done: { bar: "var(--ko-green)", icon: "check_circle", color: "var(--ko-green-text)" },
  current: { bar: "var(--ko-text)", icon: "radio_button_checked", color: "var(--ko-text)" },
  coming: {
    bar: "var(--ko-sunken)",
    icon: "radio_button_unchecked",
    color: "var(--ko-border-strong)",
  },
} as const;

/**
 * `Vue d’ensemble` (boards FinMarieAvancement, FinMarieAvancementSombre): the next step and the features ready, the six
 * steps with their dates, then what her site will do, group by group, with how many features are ready.
 */
export function OverviewPage({
  data,
  onGroup,
  m,
}: {
  data: ProgressRead;
  onGroup(id: string): void;
  m: Messages;
}) {
  const format = useFormat();
  const lead = leadOf(m, format, data);
  const steps = stepsOf(m, format, data);
  const stateWord = {
    done: m["tickets.progress.stepDone"](),
    current: m["tickets.progress.stepCurrent"](),
    coming: m["tickets.progress.stepComing"](),
  };
  return (
    <div style={{ ...NARROW, display: "flex", flexDirection: "column" }}>
      <h1 style={{ ...H1, marginBlockStart: 2 }}>{m["tickets.progress.title"]()}</h1>
      <p style={{ ...ROW, gap: 8, margin: "6px 0 0", fontSize: 15 }}>
        <Icon name={lead.all ? "check_circle" : "event"} size={18} />
        {lead.all ? (
          <strong style={STRONG}>{m["tickets.progress.allReady"]()}</strong>
        ) : (
          <span>
            <strong style={STRONG}>{lead.next}</strong>
            <span style={{ color: "var(--ko-muted)" }}> · {lead.ready}</span>
          </span>
        )}
      </p>
      <ol style={{ ...STEPS, marginBlockStart: 17 }} aria-label={m["tickets.progress.steps"]()}>
        {steps.map((step) => {
          const look = STEP_LOOK[step.state];
          return (
            <li key={step.id} aria-current={step.state === "current" ? "step" : undefined}>
              <span
                aria-hidden="true"
                style={{ ...STEP_BAR, display: "block", background: look.bar }}
              />
              <span
                style={{
                  ...ROW,
                  gap: 4,
                  fontSize: 15,
                  color: look.color,
                  fontWeight: step.state === "current" ? 600 : 400,
                }}
              >
                <Icon name={look.icon} size={16} />
                <span
                  style={{ color: step.state === "coming" ? "var(--ko-muted)" : "var(--ko-text)" }}
                >
                  {step.name}
                </span>
                <span className="ko-visually-hidden">{`, ${stateWord[step.state]}`}</span>
              </span>
              <span style={{ ...CELL_LINE, fontSize: 13, marginBlockStart: 7 }}>{step.detail}</span>
            </li>
          );
        })}
      </ol>
      <h2 style={{ ...H2, marginBlockStart: 16, marginBlockEnd: 10 }}>
        {m["tickets.progress.groups"]()}
      </h2>
      <Table<ProgressGroup>
        label={m["tickets.progress.groupsTable"]()}
        rows={data.groups}
        rowKey={(group) => group.id}
        onRowClick={(group) => onGroup(group.id)}
        columns={[
          {
            id: "group",
            header: head(m["tickets.progress.colGroup"]()),
            width: "50%",
            cell: (group) => (
              <span style={{ display: "block", minInlineSize: 0, paddingInlineStart: 2 }}>
                <strong style={{ ...STRONG, display: "block", fontSize: 15, lineHeight: "18px" }}>
                  {group.title}
                </strong>
                <span style={{ ...CELL_LINE, lineHeight: "17px" }}>{group.description}</span>
              </span>
            ),
          },
          {
            id: "ready",
            header: head(m["tickets.progress.colReady"]()),
            width: "24.5%",
            cell: (group) => (
              <span
                style={{ display: "flex", flexDirection: "column", gap: 8, marginInlineEnd: -16 }}
              >
                <span style={{ fontSize: 14, color: "var(--ko-muted)" }}>
                  {m["tickets.progress.groupReady"](group)}
                </span>
                <ReadyBar ready={group.ready} total={group.total} />
              </span>
            ),
          },
          {
            id: "state",
            header: head(m["tickets.progress.colState"]()),
            cell: (group) => <ReadinessWord state={group.state} group m={m} />,
          },
          {
            id: "open",
            header: <span className="ko-visually-hidden">{m["tickets.progress.colOpen"]()}</span>,
            width: "56px",
            cell: () => CHEVRON,
          },
        ]}
      />
      <p style={{ ...MUTED, fontSize: 14, marginBlockStart: 12, paddingInlineStart: 4 }}>
        {m["tickets.progress.range"]({
          from: data.groups.length === 0 ? 0 : 1,
          to: data.groups.length,
          total: data.groups.length,
        })}
      </p>
    </div>
  );
}

/** Ten features a page, as the board shows them. */
const PER_PAGE = 10;

/** The features whose title or summary holds the words typed, ignoring case and accents. */
export function matching(group: ProgressGroup, query: string) {
  const plain = (text: string) =>
    text
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLocaleLowerCase();
  const wanted = plain(query.trim());
  return group.features
    .map((feature, index) => ({ feature, index }))
    .filter(
      ({ feature }) =>
        wanted === "" || plain(`${feature.title} ${feature.summary}`).includes(wanted),
    );
}

/**
 * A group (board FinMarieAvancementGroupe): back, its title, its features ready and its description, `Rechercher`, then
 * its features with how many things to check and their readiness, ten a page.
 */
export function GroupPage({
  group,
  onBack,
  onFeature,
  m,
}: {
  group: ProgressGroup;
  onBack(): void;
  /** Opens a feature by its place in the group, from 0. */
  onFeature(index: number): void;
  m: Messages;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const found = matching(group, query);
  const view = paginate(found.length, page, PER_PAGE);
  // A new search starts on the first page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the words change.
  useEffect(() => setPage(1), [query]);
  const shown = found.slice(view.from === 0 ? 0 : view.from - 1, view.to);
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ ...ROW, alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
        <span style={{ marginBlockStart: 12 }}>
          <RoundButton
            icon="chevron_left"
            directional
            label={m["tickets.progress.back"]({ page: m["tickets.progress.title"]() })}
            onClick={onBack}
          />
        </span>
        <div style={{ flex: "1 1 320px", minInlineSize: 0 }}>
          <h1 style={{ ...H1, marginBlockStart: 3 }}>{group.title}</h1>
          <p style={{ ...MUTED, fontSize: 15, marginBlockStart: 5 }}>
            <span style={{ color: "var(--ko-text)" }}>
              {m["tickets.progress.groupLead"](group)}
            </span>
            {group.description ? ` · ${group.description}` : ""}
          </p>
        </div>
        <div style={{ inlineSize: 276, maxInlineSize: "100%", marginBlockStart: 11 }}>
          <SearchField
            value={query}
            onChange={setQuery}
            label={m["tickets.progress.searchLabel"]()}
            placeholder={m["tickets.progress.search"]()}
            clearLabel={m["tickets.progress.searchClear"]()}
          />
        </div>
      </div>
      <div style={{ marginBlockStart: 14 }}>
        <Table<(typeof found)[number]>
          label={m["tickets.progress.featuresTable"]()}
          rows={shown}
          rowKey={({ index }) => String(index)}
          onRowClick={({ index }) => onFeature(index)}
          empty={<p style={MUTED}>{m["tickets.progress.none"]({ query: query.trim() })}</p>}
          columns={[
            {
              id: "feature",
              header: head(m["tickets.progress.colFeature"]()),
              width: "62%",
              cell: ({ feature }) => (
                <span style={{ fontSize: 15, paddingInlineStart: 2 }}>
                  <strong style={STRONG}>{feature.title}</strong>
                  {feature.summary ? (
                    <span style={{ color: "var(--ko-muted)", fontSize: 14 }}>
                      {` · ${feature.summary}`}
                    </span>
                  ) : null}
                </span>
              ),
            },
            {
              id: "checks",
              header: head(m["tickets.progress.colChecks"]()),
              width: "18%",
              cell: ({ feature }) => (
                <span style={{ fontSize: 14, color: "var(--ko-muted)" }}>
                  {m["tickets.progress.checks"]({ count: feature.criteria.length })}
                </span>
              ),
            },
            {
              id: "state",
              header: head(m["tickets.progress.colState"]()),
              cell: ({ feature }) => <ReadinessWord state={feature.state} m={m} />,
            },
            {
              id: "open",
              header: <span className="ko-visually-hidden">{m["tickets.progress.colOpen"]()}</span>,
              width: "48px",
              cell: () => CHEVRON,
            },
          ]}
        />
      </div>
      {found.length > 0 ? (
        <div style={{ marginBlockStart: 10 }}>
          <Pagination
            total={view.total}
            page={view.page}
            perPage={PER_PAGE}
            onPageChange={setPage}
            labels={{
              navigation: m["tickets.progress.pages"](),
              previous: m["tickets.progress.previousPage"](),
              next: m["tickets.progress.nextPage"](),
              page: (number: number) => m["tickets.progress.page"]({ page: number }),
            }}
            formatRange={(range) => m["tickets.progress.range"](range)}
          />
        </div>
      ) : null}
    </div>
  );
}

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

const CRITERION: CSSProperties = {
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

/**
 * A feature (board FinMarieAvancementFonctionnalite): its place in its group and its readiness, the previous and next
 * features (keys k and j), its title and summary, what must work numbered from 1, then `Demander un changement` (for a
 * later version) and `Un mot pas clair ?`.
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
  group: ProgressGroup;
  /** Its place in the group, from 0. */
  index: number;
  canRequest: boolean;
  onBack(): void;
  onOpen(index: number): void;
  onAsk(): void;
  onRequestChange(): void;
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
  const state =
    feature.state === "ready"
      ? m["tickets.readiness.ready"]()
      : feature.state === "building"
        ? m["tickets.readiness.building"]()
        : m["tickets.readiness.coming"]();
  return (
    <div style={{ ...NARROW, display: "flex", flexDirection: "column" }}>
      <div style={{ ...ROW, marginBlockStart: -2 }}>
        <RoundButton
          icon="chevron_left"
          directional
          label={m["tickets.progress.back"]({ page: group.title })}
          onClick={onBack}
        />
        <span style={{ ...MUTED, fontSize: 14, flex: "1 1 200px", marginInlineStart: 2 }}>
          {m["tickets.progress.position"]({
            index: index + 1,
            total: group.features.length,
            group: group.title,
          })}
          {` · ${state}`}
        </span>
        <RoundButton
          icon="keyboard_arrow_up"
          label={m["tickets.progress.previous"]()}
          shortcut="k"
          disabled={previous === null}
          onClick={() => previous !== null && onOpen(previous)}
        />
        <RoundButton
          icon="keyboard_arrow_down"
          label={m["tickets.progress.nextFeature"]()}
          shortcut="j"
          disabled={next === null}
          onClick={() => next !== null && onOpen(next)}
        />
      </div>
      <h1 style={{ ...H1, fontSize: 30, marginBlockStart: 25 }}>{feature.title}</h1>
      {feature.summary ? (
        <p style={{ ...MUTED, fontSize: 17, lineHeight: 1.5, marginBlockStart: 10 }}>
          {feature.summary}
        </p>
      ) : null}
      <h2 style={{ ...H2, marginBlockStart: 20 }}>{m["tickets.progress.mustWork"]()}</h2>
      <p style={{ ...MUTED, fontSize: 14, marginBlockStart: 2 }}>
        {m["tickets.progress.mustWorkNote"]()}
      </p>
      {feature.criteria.length > 0 ? (
        <ol style={{ ...BOX, marginBlockStart: 10 }} aria-label={m["tickets.progress.criteria"]()}>
          {feature.criteria.map((text, at) => (
            // Two criteria may read the same: the place is the key, and the list never reorders here.
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of criteria
            <li key={at} style={CRITERION}>
              <span aria-hidden="true" style={{ ...MUTED, fontSize: 14, minInlineSize: 12 }}>
                {at + 1}
              </span>
              <span>{text}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p style={{ ...MUTED, marginBlockStart: 12 }}>{m["tickets.progress.noCriteria"]()}</p>
      )}
      <div style={{ ...ROW, flexWrap: "wrap", marginBlockStart: 23, paddingInlineEnd: 10 }}>
        {canRequest ? (
          <Button variant="secondary" onClick={onRequestChange} style={{ paddingInline: 14 }}>
            {m["tickets.progress.requestChange"]()}
          </Button>
        ) : null}
        <span style={{ marginInlineStart: "auto" }}>
          <UnclearButton m={m} onAsk={onAsk} />
        </span>
      </div>
    </div>
  );
}
