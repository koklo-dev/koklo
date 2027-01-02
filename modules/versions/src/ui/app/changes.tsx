import { readOf, useModuleHost } from "@koklo/shell";
import {
  Button,
  frameGeometry,
  Icon,
  MockupFrame,
  Pagination,
  paginate,
  SkeletonList,
  Table,
  type TableColumn,
  useFormat,
} from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useId, useRef, useState } from "react";
import { signed, type VersionState } from "../../domain/page.ts";
import type { DiffChange, VersionDiffRead } from "../../operations/specs.ts";
import { numberWidth } from "./elements.tsx";
import { type Messages, stateWord } from "./parts.tsx";
import type { ChangeRef } from "./routes.ts";
import {
  CELL,
  CELL_STRONG,
  ELLIPSIS,
  FROZEN,
  LEAD,
  MUTED,
  NUMBER,
  STATE_CELL,
  STRONG,
  WAITING,
} from "./styles.ts";

/**
 * What changes in a version since the one below it (`versions.diff`, KO-607), read again when something changed here or
 * elsewhere (a feature edited, a request planned); what was read stays meanwhile, until another version is asked for.
 */
export function useDiff(to: string) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  // Shared with the other windows reading the same after a change (KO-1280).
  const shared = readOf(host);
  const [read, setRead] = useState<VersionDiffRead>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    shared<VersionDiffRead>("versions.diff", { projectId, to }).then(
      (answer) => mine === latest.current && setRead(answer),
      () => mine === latest.current && setFailed(true),
    );
  }, [shared, projectId, to]);
  useEffect(() => {
    setRead(undefined);
    reload();
  }, [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { diff: read, failed, reload };
}

const DELIVERABLE_WORDS = {
  functional: "versions.deliverable.functional",
  data: "versions.deliverable.data",
  architecture: "versions.deliverable.architecture",
  technical: "versions.deliverable.technical",
  security: "versions.deliverable.security",
  design: "versions.deliverable.design",
  quality: "versions.deliverable.quality",
} as const satisfies Record<DiffChange["deliverable"], keyof Messages>;

const CHANGE_WORDS = {
  new: "versions.diff.new",
  modified: "versions.diff.modified",
  retired: "versions.diff.retired",
} as const satisfies Record<DiffChange["change"], keyof Messages>;

/** "Nouveau" green, "Modifié" orange, "Retiré" red, as the boards colour them. */
const CHANGE_COLORS: Readonly<Record<DiffChange["change"], CSSProperties>> = {
  new: FROZEN,
  modified: WAITING,
  retired: { color: "var(--ko-red-text)" },
};

const FIELD_WORDS = {
  title: "versions.diff.fieldTitle",
  summary: "versions.diff.fieldSummary",
  description: "versions.diff.fieldDescription",
  part: "versions.diff.fieldPart",
  // A screen's own fields (KO-708).
  purpose: "versions.diff.fieldPurpose",
  journey: "versions.diff.fieldJourney",
  states: "versions.diff.fieldStates",
  data: "versions.diff.fieldData",
  notes: "versions.diff.fieldNotes",
  // A screen whose mockup changed (KO-810).
  mockup: "versions.diff.fieldMockup",
  // What else an engine deliverable's item holds (KO-1302).
  content: "versions.diff.fieldContent",
} as const satisfies Record<DiffChange["what"]["fields"][number], keyof Messages>;

/** "Fonctionnel › Rappels". */
const partOf = (m: Messages, change: DiffChange) =>
  m["versions.diff.partOf"]({
    deliverable: m[DELIVERABLE_WORDS[change.deliverable]](),
    part: change.part.title,
  });

/**
 * What changes in an element, in a few words: the items it holds, criteria of a feature or features of a screen (all of
 * them for a new or retired one, "1 of 3" for a modified one), else the first of its own fields that changed (its title).
 */
export function whatWords(m: Messages, change: DiffChange): string {
  const { what } = change;
  const all = {
    feature: "versions.diff.features",
    criterion: "versions.diff.criteria",
    line: "versions.diff.lines",
  } as const;
  const some = {
    feature: "versions.diff.featuresOf",
    criterion: "versions.diff.criteriaOf",
    line: "versions.diff.linesOf",
  } as const;
  if (change.change !== "modified") return m[all[what.unit]]({ count: what.of });
  if (what.changed > 0) return m[some[what.unit]]({ changed: what.changed, of: what.of });
  const field = what.fields[0];
  return field ? m[FIELD_WORDS[field]]() : "";
}

/** How the version compared with stays, by its state: live, as it was signed, or untouched while open. */
function lowerWords(m: Messages, from: VersionDiffRead["from"]): string {
  if (from.state === "delivered") return m["versions.diff.lowerLive"]({ version: from.number });
  return signed(from.state)
    ? m["versions.diff.lowerSigned"]({ version: from.number })
    : m["versions.diff.lowerOpen"]({ version: from.number });
}

/** The summary line: how many changes in how many deliverables, by kind, then where the lower version stands. */
export function summaryOf(m: Messages, diff: VersionDiffRead): string {
  const counts = diff.counts;
  const summary = m["versions.diff.summary"]({
    count: diff.changes.length,
    deliverables: counts.deliverables,
    added: counts.new,
    modified: counts.modified,
    retired: counts.retired,
  });
  return `${summary} ${lowerWords(m, diff.from)}`;
}

const SUMMARY: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  margin: 0,
  padding: "14px 18px",
  borderRadius: 16,
  background: "var(--ko-sunken)",
  fontSize: 15,
  lineHeight: 1.5,
};

/** The board's rows are 43 px apart and its header 41 px tall: a little tighter than the other lists. */
const ROW: CSSProperties = { lineHeight: "24px", paddingBlock: 1 };
const HEADER: CSSProperties = { display: "block", paddingBlockEnd: 1 };

function columnsOf(m: Messages, changes: readonly DiffChange[]): TableColumn<DiffChange>[] {
  // As wide as the board draws it for `F-020`, wider only for an engine item's key (`rendez_vous`, KO-1306).
  const engineIds = changes
    .filter((change) => change.deliverable !== "functional" && change.deliverable !== "design")
    .map((change) => change.id);
  return [
    {
      id: "part",
      header: <span style={HEADER}>{m["versions.diff.part"]()}</span>,
      width: "256px",
      // The row's button starts here: its number tells two rows of one group apart.
      cell: (change) => (
        <span style={{ ...CELL, ...ROW, ...MUTED, ...ELLIPSIS, fontSize: 14 }}>
          {partOf(m, change)}
          <span className="ko-visually-hidden">{`, ${change.id}`}</span>
        </span>
      ),
    },
    {
      id: "number",
      header: <span style={HEADER}>{m["versions.diff.number"]()}</span>,
      width: numberWidth(engineIds, 106),
      cell: (change) => <span style={{ ...NUMBER, ...ROW }}>{change.id}</span>,
    },
    {
      id: "title",
      header: <span style={HEADER}>{m["versions.diff.element"]()}</span>,
      width: "164px",
      cell: (change) => <span style={{ ...CELL_STRONG, ...ROW, ...ELLIPSIS }}>{change.title}</span>,
    },
    {
      id: "change",
      header: <span style={HEADER}>{m["versions.diff.change"]()}</span>,
      width: "116px",
      cell: (change) => (
        <span style={{ ...CELL, ...ROW, ...STATE_CELL, ...CHANGE_COLORS[change.change] }}>
          {m[CHANGE_WORDS[change.change]]()}
        </span>
      ),
    },
    {
      id: "what",
      header: <span style={HEADER}>{m["versions.diff.what"]()}</span>,
      cell: (change) => (
        <span style={{ ...CELL, ...ROW, ...ELLIPSIS, fontSize: 14 }}>{whatWords(m, change)}</span>
      ),
    },
    {
      id: "open",
      header: <span className="ko-visually-hidden">{m["versions.diff.openColumn"]()}</span>,
      width: "50px",
      cell: (change) => (
        <Icon
          name="chevron_right"
          size={20}
          directional
          className="ko-table__chevron"
          aria-label={m["versions.diff.open"]({ id: change.id })}
        />
      ),
    },
  ];
}

/** The diff loading, or why it could not be read, with "Réessayer". */
function Waiting({ failed, onRetry, m }: { failed: boolean; onRetry(): void; m: Messages }) {
  return failed ? (
    <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <span>{m["versions.diff.failed"]()}</span>
      <Button onClick={onRetry}>{m["versions.load.retry"]()}</Button>
    </div>
  ) : (
    <SkeletonList label={m["versions.diff.loading"]()} />
  );
}

/**
 * The tab "Changements depuis v0.1.0" (board FinChangements): the summary, then the table Livrable › groupe / N° /
 * Élément / Changement / Ce qui change with the shared pagination. A row opens the element's before/after.
 */
export function ChangesList({
  version,
  onOpen,
  m,
}: {
  version: string;
  onOpen(change: ChangeRef): void;
  m: Messages;
}) {
  const { diff, failed, reload } = useDiff(version);
  const [page, setPage] = useState(1);
  if (!diff) return <Waiting failed={failed} onRetry={reload} m={m} />;
  if (diff.changes.length === 0) {
    return (
      <p style={SUMMARY}>
        <Icon name="difference" size={20} style={{ color: "var(--ko-muted)", flex: "none" }} />
        <span>{`${m["versions.diff.empty"]({ from: diff.from.number })} ${lowerWords(m, diff.from)}`}</span>
      </p>
    );
  }
  const view = paginate(diff.changes.length, page);
  return (
    <>
      <p style={SUMMARY}>
        <Icon name="difference" size={20} style={{ color: "var(--ko-muted)", flex: "none" }} />
        <span>{summaryOf(m, diff)}</span>
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 25 }}>
        <Table<DiffChange>
          className="ko-table--list ko-table--stack"
          label={m["versions.diff.label"]({ from: diff.from.number, version: diff.to.number })}
          rows={diff.changes.slice(view.from - 1, view.to)}
          rowKey={(change) => `${change.deliverable}:${change.id}`}
          onRowClick={(change) => onOpen({ deliverable: change.deliverable, id: change.id })}
          columns={columnsOf(m, diff.changes)}
        />
        {view.pageCount > 1 ? (
          <Pagination
            total={view.total}
            page={view.page}
            onPageChange={setPage}
            labels={{
              navigation: m["versions.diff.pages"](),
              previous: m["versions.table.previous"](),
              next: m["versions.table.next"](),
              page: (number) => m["versions.table.page"]({ page: number }),
            }}
            formatRange={(range) => m["versions.table.range"](range)}
          />
        ) : null}
      </div>
    </>
  );
}

const COLUMNS: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
  gap: 16,
  alignItems: "start",
};
const SIDE_TITLE: CSSProperties = { margin: "0 0 8px 4px", fontSize: 13, ...STRONG, ...MUTED };
const LINES: CSSProperties = {
  margin: 0,
  padding: 0,
  listStyle: "none",
  border: "1px solid var(--ko-border)",
  borderRadius: 14,
  overflow: "hidden",
};
const LINE: CSSProperties = {
  padding: "10.5px 16px",
  fontSize: 15,
  lineHeight: 1.47,
  overflowWrap: "anywhere",
};
const REMOVED: CSSProperties = {
  background: "var(--ko-red-bg)",
  textDecoration: "line-through",
};
const ADDED: CSSProperties = { background: "var(--ko-green-bg)", ...STRONG };
const ROUND: CSSProperties = {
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

/** Where a version stands, as the before/after names it: "en ligne" once delivered, else its state. */
const standing = (m: Messages, state: VersionState) => stateWord(m, state);

/** One side of the before/after: the element's lines in a version, the removed struck, the new in bold. */
function Side({
  change,
  side,
  number,
  state,
  m,
}: {
  change: DiffChange;
  side: "before" | "after";
  number: string;
  state: VersionState;
  m: Messages;
}) {
  const titleId = useId();
  const lines = change[side];
  return (
    <section aria-labelledby={titleId}>
      <h3 id={titleId} style={SIDE_TITLE}>
        {m["versions.diff.side"]({ version: number, state: standing(m, state) })}
      </h3>
      {lines === null ? (
        <p style={{ ...LEAD, ...LINES, ...LINE }}>
          {m["versions.diff.absent"]({ version: number })}
        </p>
      ) : (
        <ul
          style={LINES}
          aria-label={m["versions.diff.sideLabel"]({ id: change.id, version: number })}
        >
          {lines.map((line, index) => (
            <li
              key={line.id}
              style={{
                ...LINE,
                ...(index > 0 ? { borderBlockStart: "1px solid var(--ko-border)" } : {}),
                ...(line.mark === "removed" ? REMOVED : line.mark === "added" ? ADDED : {}),
              }}
            >
              {line.mark === "same" ? (
                line.text
              ) : (
                <>
                  <span className="ko-visually-hidden">
                    {`${m[line.mark === "removed" ? "versions.diff.removedLine" : "versions.diff.addedLine"]()} `}
                  </span>
                  <span dir="auto">{line.text}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const MOCKUPS: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "center",
  alignItems: "flex-start",
  gap: "24px 48px",
  margin: 0,
  padding: "24px 24px 20px",
  borderRadius: 20,
  background: "var(--ko-sunken)",
};
/** How wide a phone is drawn on the before/after page (board FinChangementsS11), the others in proportion. */
const MOCKUP_WIDTH = { phone: 250, tablet: 320, desktop: 400 } as const;

type MockupSide = NonNullable<NonNullable<DiffChange["mockup"]>["before"]>;

/** One side of a screen's mockup: its main support's document in its frame, in the shared sandboxed renderer. */
function MockupSideFigure({
  side,
  label,
  strong,
  title,
  m,
}: {
  side: MockupSide | null;
  label: string;
  strong: boolean;
  title: string;
  m: Messages;
}) {
  const caption = (
    <figcaption
      style={{
        fontSize: 15,
        textAlign: "center",
        ...(strong ? STRONG : { color: "var(--ko-muted)" }),
      }}
    >
      {label}
    </figcaption>
  );
  if (!side || side.html === null) {
    return (
      <figure style={{ margin: 0, display: "grid", gap: 12, inlineSize: MOCKUP_WIDTH.phone }}>
        <p style={{ ...LEAD, ...LINES, ...LINE, background: "var(--ko-raised)" }}>
          {side ? m["versions.diff.mockupTooLarge"]() : title}
        </p>
        {caption}
      </figure>
    );
  }
  const geometry = frameGeometry(side.support, side.width);
  const width = MOCKUP_WIDTH[side.support];
  const scale = width / geometry.width;
  return (
    <figure style={{ margin: 0, display: "grid", gap: 12, inlineSize: width }}>
      <div style={{ inlineSize: width, blockSize: Math.round(geometry.height * scale) }}>
        <MockupFrame
          html={side.html}
          geometry={geometry}
          scale={scale}
          address={side.address}
          title={title}
        />
      </div>
      {caption}
    </figure>
  );
}

/** A screen's mockup before and after, side by side (board FinChangementsS11, KO-810). */
function MockupSides({
  change,
  diff,
  m,
}: {
  change: DiffChange;
  diff: VersionDiffRead;
  m: Messages;
}) {
  const mockup = change.mockup;
  if (!mockup) return null;
  const sideOf = (side: "before" | "after") => {
    const { number, state } = side === "before" ? diff.from : diff.to;
    const drawn = mockup[side];
    const support = drawn ? m[SUPPORT_WORDS[drawn.support]]() : "";
    return (
      <MockupSideFigure
        side={drawn}
        strong={side === "after"}
        label={m["versions.diff.mockupSide"]({ version: number, state: standing(m, state) })}
        title={
          drawn
            ? m["versions.diff.mockupLabel"]({ id: change.id, version: number, support })
            : m["versions.diff.noMockup"]({ version: number })
        }
        m={m}
      />
    );
  };
  return (
    <section style={MOCKUPS} aria-label={m["versions.diff.mockups"]({ id: change.id })}>
      {sideOf("before")}
      {sideOf("after")}
    </section>
  );
}

const SUPPORT_WORDS = {
  phone: "versions.diff.supportPhone",
  desktop: "versions.diff.supportDesktop",
  tablet: "versions.diff.supportTablet",
} as const satisfies Record<MockupSide["support"], keyof Messages>;

/**
 * The before/after of one element (board FinChangementsF020): back to the list, its number and title, where it sits and
 * whether the client asked for it, its change, then its lines in each version. What else the change touches (a screen, a
 * scenario, a ticket) joins with those modules: the block is left out until one exists.
 */
export function ChangePage({
  version,
  change: asked,
  onBack,
  m,
}: {
  version: string;
  change: ChangeRef;
  onBack(): void;
  m: Messages;
}) {
  const format = useFormat();
  const { diff, failed, reload } = useDiff(version);
  const back = (
    <button
      type="button"
      style={ROUND}
      aria-label={m["versions.diff.back"]()}
      title={m["versions.diff.back"]()}
      onClick={onBack}
    >
      <Icon name="chevron_left" directional />
    </button>
  );
  if (!diff) return <Waiting failed={failed} onRetry={reload} m={m} />;
  const change = diff.changes.find(
    (line) => line.deliverable === asked.deliverable && line.id === asked.id,
  );
  if (!change) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        {back}
        <p style={LEAD}>{m["versions.diff.gone"]({ version: diff.to.number })}</p>
      </div>
    );
  }
  const asker = change.requested;
  const date = asker ? format.date(asker.at, { day: "numeric", month: "short" }) : "";
  const where = asker
    ? `${partOf(m, change)} · ${
        asker.by
          ? m["versions.diff.requested"]({ person: asker.by.split(/\s+/)[0] ?? "", date })
          : m["versions.diff.requestedNoName"]({ date })
      }`
    : partOf(m, change);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
        {back}
        <div style={{ display: "grid", gap: 2, flex: 1, minInlineSize: 0 }}>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: "-0.01em" }}>
            {m["versions.diff.heading"]({ id: change.id, title: change.title })}
          </h2>
          <p style={LEAD}>{where}</p>
        </div>
        <span style={{ ...STATE_CELL, ...CHANGE_COLORS[change.change], paddingBlockStart: 18 }}>
          {m[CHANGE_WORDS[change.change]]()}
        </span>
      </div>
      {change.mockup ? <MockupSides change={change} diff={diff} m={m} /> : null}
      {/* A screen whose mockup alone changed shows its mockups only (board FinChangementsS11). */}
      {!change.mockup ||
      change.what.changed > 0 ||
      change.what.fields.some((field) => field !== "mockup") ? (
        <div style={COLUMNS}>
          <Side
            change={change}
            side="before"
            number={diff.from.number}
            state={diff.from.state}
            m={m}
          />
          <Side change={change} side="after" number={diff.to.number} state={diff.to.state} m={m} />
        </div>
      ) : null}
    </div>
  );
}
