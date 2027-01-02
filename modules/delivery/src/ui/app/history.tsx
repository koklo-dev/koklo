import {
  Badge,
  type BadgeTone,
  Button,
  Menu,
  Pagination,
  SearchField,
  SkeletonList,
  Table,
  type TableColumn,
  useFormat,
} from "@koklo/ui";
import { type CSSProperties, useState } from "react";
import type { HistoryRead } from "../../operations/history.ts";
import { useDeliveryRead } from "./read.ts";
import { ALERT, CELL, CELL_MUTED, CENTER, H1, LEAD, MONO, NOTICE_TITLE } from "./styles.ts";
import { environmentName, type Messages, pagerLabels } from "./words.ts";

type Item = HistoryRead["items"][number];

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
  flex: 1,
  minInlineSize: 0,
};
const TOOLS: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  marginInlineStart: "auto",
};
const SEARCH: CSSProperties = { inlineSize: 240, maxInlineSize: "100%" };
const WHAT: CSSProperties = { display: "flex", flexDirection: "column", gap: 2, paddingBlock: 4 };

/** A deployment's result: live once its site answered, else the run's outcome. */
function resultOf(item: Item): { state: string; tone: BadgeTone } {
  if (item.health === "answers") return { state: "live", tone: "new" };
  if (item.health === "silent") return { state: "silent", tone: "changed" };
  if (item.health === "checking") return { state: "checking", tone: "info" };
  if (item.state === "succeeded") return { state: "succeeded", tone: "new" };
  if (item.state === "failed") return { state: "failed", tone: "retired" };
  return { state: item.state, tone: "info" };
}

function columns(m: Messages, when: (at: string) => string): TableColumn<Item>[] {
  return [
    {
      id: "date",
      header: <span>{m["delivery.history.colDate"]()}</span>,
      width: "170px",
      cell: (row) => <span style={CELL}>{when(row.at)}</span>,
    },
    {
      id: "environment",
      header: <span>{m["delivery.history.colEnvironment"]()}</span>,
      width: "150px",
      cell: (row) => <span style={CELL}>{environmentName(m, row.environment)}</span>,
    },
    {
      id: "what",
      header: <span>{m["delivery.history.colWhat"]()}</span>,
      cell: (row) => (
        <span style={WHAT}>
          <span style={CELL}>{row.headline || (row.version ? `v${row.version}` : row.ref)}</span>
          <span style={MONO}>
            {row.version ? `v${row.version} · ` : ""}
            {row.commit}
            {row.pullNumber !== null ? ` · #${row.pullNumber}` : ""}
          </span>
        </span>
      ),
    },
    {
      id: "by",
      header: <span>{m["delivery.history.colBy"]()}</span>,
      width: "170px",
      cell: (row) =>
        row.source === "report" ? (
          <span style={CELL_MUTED}>{m["delivery.history.reported"]()}</span>
        ) : (
          <span style={CELL}>{row.mergedBy ?? "–"}</span>
        ),
    },
    {
      id: "result",
      header: <span>{m["delivery.history.colResult"]()}</span>,
      width: "150px",
      cell: (row) => {
        const result = resultOf(row);
        const badge = (
          <Badge tone={result.tone}>{m["delivery.history.result"]({ state: result.state })}</Badge>
        );
        return row.runUrl ? (
          <a href={row.runUrl} target="_blank" rel="noopener noreferrer">
            {badge}
          </a>
        ) : (
          badge
        );
      },
    },
  ];
}

/**
 * The history (KO-1103, board FinLivraisonHistorique): every deployment Koklo read, newest first, ten a page, for one
 * environment or all, searched in what went live.
 */
export function HistoryPage({ m }: { m: Messages }) {
  const format = useFormat();
  const [environment, setEnvironment] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const { state, reload } = useDeliveryRead<HistoryRead>("delivery.history", {
    page,
    ...(environment ? { environment } : {}),
    ...(query.trim() ? { search: query.trim() } : {}),
  });
  const when = (at: string) =>
    format.date(at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  if (state.kind === "loading") return <SkeletonList label={m["delivery.load.loading"]()} />;
  if (state.kind === "failed") {
    return (
      <div role="alert" style={ALERT}>
        <span>{m["delivery.load.failed"]()}</span>
        <Button onClick={reload}>{m["delivery.load.retry"]()}</Button>
      </div>
    );
  }
  const data = state.data;
  const chosen = data.environments.find((item) => item.id === environment);
  return (
    <>
      <div style={HEAD_ROW}>
        <div style={TITLES}>
          <h1 style={H1}>{m["delivery.history.title"]()}</h1>
          <p style={LEAD}>{m["delivery.history.lead"]()}</p>
        </div>
        <div style={TOOLS}>
          <Menu
            trigger={
              <Button icon="filter_list" aria-label={m["delivery.history.filter"]()}>
                {chosen ? environmentName(m, chosen) : m["delivery.history.all"]()}
              </Button>
            }
            entries={[
              {
                id: "all",
                label: m["delivery.history.all"](),
                onSelect: () => {
                  setEnvironment(null);
                  setPage(1);
                },
              },
              ...data.environments.map((item) => ({
                id: item.id,
                label: environmentName(m, item),
                onSelect: () => {
                  setEnvironment(item.id);
                  setPage(1);
                },
              })),
            ]}
          />
          <div style={SEARCH}>
            <SearchField
              value={query}
              onChange={(value) => {
                setQuery(value);
                setPage(1);
              }}
              label={m["delivery.history.search"]()}
              placeholder={m["delivery.history.searchPlaceholder"]()}
              clearLabel={m["delivery.history.clear"]()}
            />
          </div>
        </div>
      </div>
      {data.total === 0 ? (
        <div style={{ ...CENTER, minBlockSize: 200 }}>
          <p style={NOTICE_TITLE}>
            {query.trim() || environment
              ? m["delivery.history.noneFound"]()
              : m["delivery.history.none"]()}
          </p>
        </div>
      ) : (
        <>
          <Table<Item>
            className="ko-table--list ko-table--stack"
            label={m["delivery.history.label"]()}
            rows={data.items}
            rowKey={(row) => row.id}
            columns={columns(m, when)}
          />
          <Pagination
            total={data.total}
            page={data.page}
            perPage={data.pageSize}
            onPageChange={setPage}
            labels={pagerLabels(m)}
            formatRange={(range) => m["delivery.history.range"](range)}
          />
        </>
      )}
    </>
  );
}
