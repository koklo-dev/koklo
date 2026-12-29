import { Button, DEFAULT_PER_PAGE, Pagination, paginate, Table } from "@koklo/ui";
import type { ReactNode } from "react";
import type { GroupLine, SpecVersion } from "./api.ts";
import { type Messages, paginationLabels } from "./labels.ts";
import { chevronColumn, VersionFilter } from "./parts.tsx";
import { ReviewBanner } from "./proposal.tsx";
import { ACTIONS, BAR, ELLIPSIS, FIT, H1, MUTED, PAGE, ROW, STRONG, TITLE_ROW } from "./styles.ts";

/** A group is written once it holds a feature, reviewed once Koklo's proposals in it all are, and frozen when all of them are. */
const GROUP_STATES = {
  empty: { label: "functional.groups.toWrite", color: "var(--ko-muted)" },
  to_review: { label: "functional.groups.toReview", color: "var(--ko-amber-text)" },
  // Koklo's proposals, all reviewed (board FinRelecturePret).
  reviewed: { label: "functional.groups.reviewed", color: "var(--ko-green-text)" },
  // Written, its version not frozen yet: "À cadrer" (boards FinParFonctionnelToutes, FinParFonctionnelV2).
  written: { label: "functional.feature.toFrame", color: "var(--ko-amber-text)" },
  frozen: { label: "functional.feature.frozen", color: "var(--ko-green-text)" },
} as const;

/** The table of the groups (boards FinCadrageEssentiel, FinCadrageFige); the counts follow "Planned for". */
export function GroupsHome({
  groups,
  toReview,
  notice,
  versions,
  version,
  onVersion,
  page,
  onPage,
  canWrite,
  onAdd,
  onFreeze,
  onOpenReview,
  banner,
  onOpen,
  search,
  m,
}: {
  /** Freezing, offered beside the list while features are still to review: it is then refused, saying how many. */
  onFreeze?: (() => void) | undefined;
  /** Opens the Review on the Functional page, where the proposals are reviewed (KO-504). */
  onOpenReview?: (() => void) | undefined;
  /** What holds for the version (frozen), or what can now be done (freeze). */
  banner?: ReactNode;
  groups: readonly GroupLine[];
  /** Koklo's proposals nobody kept yet: said above the table (board FinCadrageEssentiel). */
  toReview: number;
  /** What the latest run still asks of the person. */
  notice?: ReactNode;
  versions: readonly SpecVersion[];
  version: string;
  onVersion(version: string): void;
  page: number;
  onPage(page: number): void;
  canWrite: boolean;
  onAdd(): void;
  onOpen(id: string): void;
  /** The search field of the header. */
  search: ReactNode;
  m: Messages;
}) {
  const view = paginate(groups.length, page);
  const total = {
    groups: groups.length,
    features: groups.reduce((sum, group) => sum + group.featureCount, 0),
    criteria: groups.reduce((sum, group) => sum + group.criteriaCount, 0),
  };
  return (
    <div style={{ ...PAGE, gap: 17 }}>
      <div style={{ ...BAR, ...TITLE_ROW, gap: 16 }}>
        <div style={{ ...ROW, alignItems: "baseline", position: "relative", insetBlockStart: 1 }}>
          <h1 style={H1}>{m["functional.groups.title"]()}</h1>
          <span style={{ ...MUTED, fontSize: 15 }}>
            {
              // Once the project has several versions, a list other than the first version's says what it covers
              // (boards FinParFonctionnelToutes, FinParFonctionnelV2).
              version === "all" && versions.length > 1
                ? m["functional.groups.countsAll"](total)
                : version !== "all" && versions[0] !== undefined && version !== versions[0].number
                  ? m["functional.groups.countsFor"]({ ...total, version })
                  : m["functional.groups.counts"](total)
            }
            {notice}
            {toReview > 0 ? ` ${m["functional.groups.proposedBy"]()}` : null}
          </span>
        </div>
        {search}
      </div>
      {toReview > 0 ? <ReviewBanner count={toReview} onOpenReview={onOpenReview} m={m} /> : null}
      {banner}
      <div style={{ ...BAR, marginBlock: toReview > 0 || banner ? 1 : 0 }}>
        <VersionFilter versions={versions} value={version} onChange={onVersion} m={m} />
        <span style={ACTIONS}>
          {onFreeze && version !== "all" ? (
            <Button icon="verified" onClick={onFreeze}>
              {m["functional.freeze.button"]({ version })}
            </Button>
          ) : null}
          {canWrite ? (
            <Button icon="add" onClick={onAdd}>
              {m["functional.groups.add"]()}
            </Button>
          ) : null}
        </span>
      </div>
      <div style={FIT}>
        <Table
          className="ko-table--list ko-table--stack"
          label={m["functional.groups.table"]()}
          rows={groups.slice((view.page - 1) * DEFAULT_PER_PAGE, view.page * DEFAULT_PER_PAGE)}
          rowKey={(group) => group.id}
          onRowClick={(group) => onOpen(group.id)}
          columns={[
            {
              id: "group",
              header: m["functional.groups.colGroup"](),
              cell: (group) => (
                <span
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    lineHeight: 1.35,
                    paddingBlock: "4.5px 3.5px",
                  }}
                >
                  <strong style={{ ...ELLIPSIS, ...STRONG }}>{group.title}</strong>
                  <span style={{ ...MUTED, ...ELLIPSIS, fontSize: 14 }}>{group.description}</span>
                </span>
              ),
            },
            {
              id: "features",
              header: m["functional.groups.colFeatures"](),
              width: "186px",
              cell: (group) => (
                <span style={{ ...MUTED, fontSize: 14 }}>
                  {m["functional.groups.features"]({ count: group.featureCount })}
                </span>
              ),
            },
            {
              id: "criteria",
              header: m["functional.groups.colCriteria"](),
              width: "126px",
              cell: (group) => (
                <span style={{ ...MUTED, fontSize: 14 }}>
                  {m["functional.groups.criteria"]({ count: group.criteriaCount })}
                </span>
              ),
            },
            {
              id: "state",
              header: m["functional.groups.colState"](),
              width: "126px",
              cell: (group) => (
                <strong style={{ fontSize: 14, color: GROUP_STATES[group.state].color }}>
                  {m[GROUP_STATES[group.state].label]()}
                </strong>
              ),
            },
            chevronColumn<GroupLine>(m),
          ]}
        />
      </div>
      <Pagination
        total={view.total}
        page={view.page}
        onPageChange={onPage}
        labels={paginationLabels(m, m["functional.groups.pages"]())}
        formatRange={(range) => m["functional.page.range"](range)}
      />
    </div>
  );
}
