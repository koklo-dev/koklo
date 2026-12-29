import { Button, Icon, Pagination, paginate, Table, type TableColumn } from "@koklo/ui";
import { type CSSProperties, useId, useState } from "react";
import type { VersionLine, VersionsList } from "./list.ts";
import { type Messages, stateWord } from "./parts.tsx";
import { H1, LEAD, MUTED, STRONG } from "./styles.ts";

/** A row of the table: a version, or "Plus tard" last. */
type Row =
  | { readonly kind: "version"; readonly version: VersionLine }
  | { readonly kind: "later"; readonly count: number };

const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 24,
  minBlockSize: "100%",
  padding: "32px clamp(16px, 4cqi, 40px) 24px",
};
const HEAD: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  flexWrap: "wrap",
  gap: 16,
};
/** A cell's content: the board's rows are 45 px apart, roomier than a list of items. */
const CELL: CSSProperties = { display: "block", lineHeight: "26px", paddingBlockStart: 2 };
const CELL_STRONG: CSSProperties = { ...CELL, ...STRONG };
const CELL_MUTED: CSSProperties = {
  ...CELL,
  ...MUTED,
  fontSize: 14,
  lineHeight: "27px",
  paddingBlockStart: 1,
};
const EXPLAIN: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
  gap: "16px 24px",
  margin: 0,
  padding: 0,
  listStyle: "none",
};
const EXPLAIN_TITLE: CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600 };
const EXPLAIN_TEXT: CSSProperties = {
  margin: "6px 0 0",
  fontSize: 14,
  lineHeight: 1.5,
  color: "var(--ko-muted)",
};

/** What a version holds, in words: its features and deliverables once framed, else what is planned for it. */
export function contentWords(m: Messages, version: VersionLine): string {
  const { content } = version;
  return content.deliverables > 0
    ? m["versions.table.framed"]({
        features: content.features,
        deliverables: content.deliverables,
      })
    : m["versions.table.planned"]({ count: content.planned });
}

/** "On peut cadrer v0.2.0 avant d'avoir fini v0.1.0.": the current version, and the one after it or Koklo's proposal. */
function leadOf(m: Messages, list: VersionsList): string {
  const index = list.versions.findIndex((line) => line.current);
  const current = list.versions[index]?.number ?? list.versions[0]?.number ?? list.proposed;
  const next = (index >= 0 ? list.versions[index + 1]?.number : undefined) ?? list.proposed;
  return m["versions.all.lead"]({ current, next });
}

/** The table's columns: Version, Contenu, État, Mise en ligne, and the chevron that opens the row. */
function columnsOf(m: Messages, client: string | null): TableColumn<Row>[] {
  return [
    {
      id: "version",
      header: m["versions.table.version"](),
      width: "156px",
      cell: (row) => (
        <span style={CELL_STRONG}>
          {row.kind === "version"
            ? m["versions.trail.version"]({ version: row.version.number })
            : m["versions.table.later"]()}
        </span>
      ),
    },
    {
      id: "content",
      header: m["versions.table.content"](),
      cell: (row) => (
        <span style={CELL_MUTED}>
          {row.kind === "version"
            ? contentWords(m, row.version)
            : m["versions.table.laterContent"]({ count: row.count })}
        </span>
      ),
    },
    {
      id: "state",
      header: m["versions.table.state"](),
      width: "186px",
      cell: (row) =>
        row.kind === "version" ? (
          <span style={{ ...CELL_STRONG, fontSize: 14 }}>
            {stateWord(m, row.version.state, client)}
          </span>
        ) : null,
    },
    {
      id: "live",
      header: m["versions.table.live"](),
      width: "160px",
      cell: (row) =>
        row.kind === "version" ? (
          <span style={CELL_MUTED}>{m["versions.table.toPlan"]()}</span>
        ) : null,
    },
    {
      id: "open",
      header: <span className="ko-visually-hidden">{m["versions.table.openColumn"]()}</span>,
      width: "50px",
      cell: (row) => (
        <Icon
          name="chevron_right"
          size={20}
          directional
          className="ko-table__chevron"
          aria-label={
            row.kind === "version"
              ? m["versions.table.openVersion"]({ version: row.version.number })
              : m["versions.table.openLater"]()
          }
        />
      ),
    },
  ];
}

/**
 * `Toutes les versions` (board FinParToutes, KO-601): every version of the project with what it holds, its state and its
 * go-live ("à prévoir" until Delivery plans one, sprint 11), then "Plus tard"; "Nouvelle version" for a person who may
 * open one; and how versions move forward.
 */
export function AllVersions({
  list,
  onOpenVersion,
  onOpenLater,
  onCreate,
  m,
}: {
  list: VersionsList;
  onOpenVersion(number: string): void;
  onOpenLater(): void;
  /** Opens "Nouvelle version"; left out when the person may not open one. */
  onCreate?: () => void;
  m: Messages;
}) {
  const titleId = useId();
  const [page, setPage] = useState(1);
  const rows: Row[] = [
    ...list.versions.map((version) => ({ kind: "version" as const, version })),
    { kind: "later", count: list.later },
  ];
  const view = paginate(rows.length, page);
  const shown = rows.slice(view.from - 1, view.to);
  const open = (row: Row) =>
    row.kind === "version" ? onOpenVersion(row.version.number) : onOpenLater();
  return (
    <div style={PAGE}>
      <div style={HEAD}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, minInlineSize: 0 }}>
          <h1 id={titleId} style={H1}>
            {m["versions.all.title"]()}
          </h1>
          <p style={LEAD}>{leadOf(m, list)}</p>
        </div>
        {onCreate ? (
          <Button variant="primary" icon="add" onClick={onCreate}>
            {m["versions.all.create"]()}
          </Button>
        ) : null}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 25 }}>
        <Table<Row>
          className="ko-table--list ko-table--stack"
          label={m["versions.table.label"]()}
          rows={shown}
          rowKey={(row) => (row.kind === "version" ? row.version.id : "later")}
          onRowClick={open}
          columns={columnsOf(m, list.client)}
        />
        <Pagination
          total={view.total}
          page={view.page}
          onPageChange={setPage}
          labels={{
            navigation: m["versions.table.pages"](),
            previous: m["versions.table.previous"](),
            next: m["versions.table.next"](),
            page: (number) => m["versions.table.page"]({ page: number }),
          }}
          formatRange={(range) => m["versions.table.range"](range)}
        />
      </div>
      <ul style={EXPLAIN} aria-label={m["versions.explain.label"]()}>
        {(
          [
            ["versions.explain.plannedTitle", "versions.explain.planned"],
            ["versions.explain.signTitle", "versions.explain.sign"],
            ["versions.explain.afterTitle", "versions.explain.after"],
          ] as const
        ).map(([title, text]) => (
          <li key={title}>
            <h2 style={EXPLAIN_TITLE}>{m[title]()}</h2>
            <p style={EXPLAIN_TEXT}>{m[text]()}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
