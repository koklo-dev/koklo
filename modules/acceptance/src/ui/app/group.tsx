import {
  Button,
  Icon,
  IconButton,
  Pagination,
  paginate,
  SearchField,
  SkeletonList,
  Table,
  type TableColumn,
} from "@koklo/ui";
import { type CSSProperties, useState } from "react";
import { normalized } from "../../domain/search.ts";
import type { GroupRead } from "../../operations/pages.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { usePageRead } from "./read.ts";
import { ALERT, CENTER, H1, LEAD, NOTICE_TITLE } from "./styles.ts";
import { clientName, pagerLabels, playersLabel, toneOf } from "./words.ts";

/** A row of the group's table: one of its features (its scenarios) or one of the client's trials. */
type Row =
  | { readonly kind: "feature"; readonly feature: GroupRead["features"][number] }
  | { readonly kind: "trial"; readonly trial: GroupRead["trials"][number] };

/** 10 checks a page (`1–5 sur 5`). */
const PER_PAGE = 10;

/** The page's parts as the board spaces them (14 px). */
const COLUMN: CSSProperties = { display: "flex", flexDirection: "column", gap: 14 };
const HEAD_ROW: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 14,
};
const TITLES: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 2,
  minInlineSize: 0,
};
const SEARCH: CSSProperties = { inlineSize: 276, maxInlineSize: "100%", marginInlineStart: "auto" };
const CELL: CSSProperties = { fontSize: 14, color: "var(--ko-muted)" };
const LINE: CSSProperties = { ...LEAD, fontSize: 14, fontVariantNumeric: "tabular-nums" };

/** A feature's result: `4 sur 4 passent` green once all pass, red while one fails, `À jouer` (muted) before any is played. */
function featureResult(m: Messages, feature: GroupRead["features"][number]) {
  if (feature.passed === 0 && feature.failed === 0) {
    return { label: m["acceptance.group.toPlay"](), color: "var(--ko-muted)" };
  }
  const label = m["acceptance.group.passing"]({ passed: feature.passed, total: feature.scenarios });
  if (feature.failed > 0) return { label, color: toneOf("failed") };
  return { label, color: toneOf(feature.passed === feature.scenarios ? "passed" : "other") };
}

/** A trial's result: `Passe`, `Échoue` (with its defect's ticket once made: `Échoue · TK-115`), `À rejouer`, `À jouer`. */
function trialResult(m: Messages, trial: GroupRead["trials"][number]) {
  const label = m["acceptance.group.trialState"]({ state: trial.state });
  const color =
    trial.state === "works"
      ? toneOf("passed")
      : trial.state === "returned"
        ? toneOf("failed")
        : "var(--ko-muted)";
  return { label: trial.ticket ? `${label} · ${trial.ticket}` : label, color };
}

function columns(m: Messages, data: GroupRead): TableColumn<Row>[] {
  const client = clientName(m, data.client);
  return [
    {
      id: "check",
      header: <span>{m["acceptance.group.check"]()}</span>,
      width: "504px",
      cell: (row) =>
        row.kind === "feature" ? (
          // One pixel down: the count's smaller type raises the line (board FinRecetteParcours).
          <span style={{ fontSize: 15, position: "relative", insetBlockStart: 1 }}>
            <strong style={{ fontWeight: 600 }}>{row.feature.title}</strong>
            <span style={CELL}>
              {" · "}
              {m["acceptance.group.scenarios"]({ count: row.feature.scenarios })}
            </span>
          </span>
        ) : (
          <strong style={{ fontSize: 15, fontWeight: 600 }}>
            {m["acceptance.group.trial"]({ client, title: row.trial.title })}
          </strong>
        ),
    },
    {
      id: "playedBy",
      header: <span>{m["acceptance.group.playedBy"]()}</span>,
      width: "156px",
      cell: (row) => (
        <span style={CELL}>
          {row.kind === "feature" ? playersLabel(m, row.feature.playedBy, data.client) : client}
        </span>
      ),
    },
    {
      id: "version",
      header: <span>{m["acceptance.group.version"]()}</span>,
      width: "92px",
      cell: () => (
        <span style={CELL}>
          {m["acceptance.group.versionNumber"]({ version: data.campaign.version })}
        </span>
      ),
    },
    {
      id: "result",
      header: <span>{m["acceptance.group.result"]()}</span>,
      cell: (row) => {
        const result =
          row.kind === "feature" ? featureResult(m, row.feature) : trialResult(m, row.trial);
        return (
          <span style={{ fontSize: 14, fontWeight: 600, color: result.color }}>{result.label}</span>
        );
      },
    },
    {
      id: "open",
      header: <span className="ko-visually-hidden">{m["acceptance.group.open"]()}</span>,
      width: "50px",
      cell: () => <Icon name="chevron_right" size={20} directional className="ko-table__chevron" />,
    },
  ];
}

/** The rows matching what was typed: a feature by its number or title, a trial by its number or title. */
function matching(rows: readonly Row[], query: string): Row[] {
  const wanted = normalized(query);
  if (!wanted) return [...rows];
  return rows.filter((row) =>
    row.kind === "feature"
      ? normalized(`${row.feature.id} ${row.feature.title}`).includes(wanted)
      : normalized(`${row.trial.key} ${row.trial.title}`).includes(wanted),
  );
}

/**
 * A group's checks (board FinRecetteParcours, KO-1004): its title, its checks passed and its description, `Rechercher`,
 * and one row per feature (its scenarios) and per trial of the client, 10 a page. A feature's row opens its scenarios,
 * a trial's row the trial's page (KO-1006).
 */
export function GroupPage({
  group,
  onBack,
  onFeature,
  onTrial,
  m,
}: {
  group: string;
  onBack(): void;
  onFeature(id: string): void;
  onTrial(key: string): void;
  m: Messages;
}) {
  const { state, reload } = usePageRead<GroupRead>("acceptance.group", { group });
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const back = (
    <IconButton
      icon="chevron_left"
      directional
      variant="outline"
      label={m["acceptance.group.back"]()}
      onClick={onBack}
    />
  );
  if (state.kind === "loading") return <SkeletonList label={m["acceptance.load.loading"]()} />;
  if (state.kind === "failed") {
    if (state.key === "acceptance.error.noGroup") {
      return (
        <div style={CENTER}>
          <h1 style={NOTICE_TITLE}>{m["acceptance.group.notFound"]()}</h1>
          <Button variant="primary" onClick={onBack}>
            {m["acceptance.group.back"]()}
          </Button>
        </div>
      );
    }
    return (
      <div role="alert" style={ALERT}>
        <span>{m["acceptance.group.failed"]()}</span>
        <Button onClick={reload}>{m["acceptance.load.retry"]()}</Button>
      </div>
    );
  }
  const data = state.data;
  const rows: Row[] = [
    ...data.features.map((feature) => ({ kind: "feature" as const, feature })),
    ...data.trials.map((trial) => ({ kind: "trial" as const, trial })),
  ];
  const wanted = query.trim();
  const shown = matching(rows, wanted);
  const view = paginate(shown.length, page, PER_PAGE);
  const lead = [
    m["acceptance.group.lead"]({ passed: data.group.passed, total: data.group.total }),
    ...(data.group.description ? [data.group.description] : []),
  ].join(" · ");
  return (
    <div style={COLUMN}>
      <div style={HEAD_ROW}>
        {back}
        <div style={TITLES}>
          <h1 style={H1}>{data.group.title}</h1>
          <p style={LEAD}>{lead}</p>
        </div>
        <div style={SEARCH}>
          <SearchField
            value={query}
            onChange={(value) => {
              setQuery(value);
              setPage(1);
            }}
            label={m["acceptance.group.search"]({ group: data.group.title })}
            placeholder={m["acceptance.group.searchPlaceholder"]()}
            clearLabel={m["acceptance.group.clear"]()}
          />
        </div>
      </div>
      {wanted ? (
        <p aria-live="polite" style={LINE}>
          {m["acceptance.group.found"]({ count: shown.length, query: wanted })}
        </p>
      ) : null}
      <Table<Row>
        className="ko-table--list ko-table--stack"
        label={m["acceptance.group.label"]({ group: data.group.title })}
        rows={shown.slice(view.from - 1, view.to)}
        rowKey={(row) => (row.kind === "feature" ? row.feature.id : row.trial.key)}
        columns={columns(m, data)}
        onRowClick={(row) => {
          if (row.kind === "feature") onFeature(row.feature.id);
          else onTrial(row.trial.key);
        }}
      />
      {shown.length > 0 ? (
        // The pager shows even on one page, a little closer to the table (board FinRecetteParcours).
        <div style={{ marginBlockStart: 0 }}>
          <Pagination
            total={view.total}
            page={view.page}
            perPage={PER_PAGE}
            onPageChange={setPage}
            labels={pagerLabels(m)}
            formatRange={(range) => m["acceptance.table.range"](range)}
          />
        </div>
      ) : null}
    </div>
  );
}
