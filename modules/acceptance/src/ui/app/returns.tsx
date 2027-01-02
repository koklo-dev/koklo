import {
  Badge,
  type BadgeTone,
  Button,
  Icon,
  Pagination,
  paginate,
  SearchField,
  SkeletonList,
  Table,
  type TableColumn,
  useFormat,
} from "@koklo/ui";
import { type CSSProperties, useState } from "react";
import { searchReturns } from "../../domain/classes.ts";
import type { ReturnItemRead, ReturnsRead } from "../../operations/returns-list.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { AddReturnDialog } from "./add-return.tsx";
import { usePageRead } from "./read.ts";
import { ALERT, CENTER, H1, LEAD, NOTICE_TITLE } from "./styles.ts";
import { pagerLabels } from "./words.ts";

/** 10 returns a page (`1–3 sur 3`). */
const PER_PAGE = 10;

const COLUMN: CSSProperties = { display: "flex", flexDirection: "column", gap: 14 };
const HEAD_ROW: CSSProperties = {
  display: "flex",
  alignItems: "center",
  paddingBlockEnd: 1,
  flexWrap: "wrap",
  gap: 14,
};
const TITLES: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 2,
  minInlineSize: 0,
  flex: 1,
};
const TOOLS: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  marginInlineStart: "auto",
};
const FOOT: CSSProperties = {
  marginBlockStart: -2,
  display: "flex",
  alignItems: "flex-start",
  gap: 14,
  flexWrap: "wrap",
};
const ADD: CSSProperties = { marginInlineStart: "auto" };
const SEARCH: CSSProperties = { inlineSize: 276, maxInlineSize: "100%" };
/** The board's rows: 49 px for a line, a long title or what follows wrapping on two (19 and 18 px lines). */
const BOX: CSSProperties = {
  display: "flex",
  alignItems: "center",
  minBlockSize: 26,
  paddingBlock: 3.5,
  whiteSpace: "normal",
};
const TITLE: CSSProperties = { ...BOX, fontSize: 15, fontWeight: 600, lineHeight: "19px" };
const CELL: CSSProperties = { ...BOX, fontSize: 14, color: "var(--ko-muted)" };
const NEXT: CSSProperties = { ...BOX, fontSize: 14, lineHeight: "18px" };
const LINE: CSSProperties = { ...LEAD, fontSize: 14 };

/** A class's chip (board FinRecetteRetours): blocking red, minor grey, change violet, to classify amber. */
const TONE: Readonly<Record<ReturnItemRead["class"], BadgeTone>> = {
  blocking: "retired",
  minor: "neutral",
  change: "koklo",
  to_classify: "changed",
};

/** Who found a return and where: `Marie · essai E-07`, `Léa · relecture des écrans`, `Automatique · scénario TS-016-1`. */
export function foundByText(m: Messages, row: ReturnItemRead): string {
  const name =
    row.foundBy ??
    (row.origin === "scenario" ? m["acceptance.returns.ci"]() : m["acceptance.returns.someone"]());
  if (row.origin === "trial" && row.trial) {
    return m["acceptance.returns.foundTrial"]({ name, trial: row.trial });
  }
  if (row.origin === "scenario" && row.scenario) {
    return m["acceptance.returns.foundScenario"]({ name, scenario: row.scenario });
  }
  return m["acceptance.returns.foundReview"]({ name });
}

/** What follows a return (`Suite`): `TK-115 · Moussa · en cours`, `TK-116 corrigé le 27 févr.`, `Dans v0.2.0`. */
function nextText(m: Messages, row: ReturnItemRead, date: (at: string) => string): string {
  const next = row.followUp;
  switch (next.kind) {
    case "proposed":
      return m["acceptance.returns.nextProposed"]({ class: next.class });
    case "ticket":
      if (next.state === "done" && next.doneAt) {
        return m["acceptance.returns.nextFixed"]({ key: next.key, date: date(next.doneAt) });
      }
      return next.assignee
        ? m["acceptance.returns.nextTicket"]({
            key: next.key,
            name: next.assignee,
            state: next.state,
          })
        : m["acceptance.returns.nextTicketNobody"]({ key: next.key, state: next.state });
    case "planned":
      return next.version
        ? m["acceptance.returns.nextPlanned"]({ version: next.version })
        : m["acceptance.returns.nextLater"]();
    default:
      return "";
  }
}

function columns(m: Messages, date: (at: string) => string): TableColumn<ReturnItemRead>[] {
  return [
    {
      id: "return",
      header: <span>{m["acceptance.returns.colReturn"]()}</span>,
      width: "340px",
      cell: (row) => <strong style={TITLE}>{row.title}</strong>,
    },
    {
      id: "class",
      header: <span>{m["acceptance.returns.colClass"]()}</span>,
      width: "206px",
      cell: (row) => (
        <span style={BOX}>
          <Badge tone={TONE[row.class]}>
            {m["acceptance.returns.class"]({ class: row.class })}
          </Badge>
        </span>
      ),
    },
    {
      id: "found",
      header: <span>{m["acceptance.returns.colFound"]()}</span>,
      width: "216px",
      cell: (row) => <span style={CELL}>{foundByText(m, row)}</span>,
    },
    {
      id: "next",
      header: <span>{m["acceptance.returns.colNext"]()}</span>,
      cell: (row) => <span style={NEXT}>{nextText(m, row, date)}</span>,
    },
    {
      id: "open",
      header: <span className="ko-visually-hidden">{m["acceptance.returns.colOpen"]()}</span>,
      width: "50px",
      cell: () => <Icon name="chevron_right" size={20} directional className="ko-table__chevron" />,
    },
  ];
}

/**
 * The returns (board FinRecetteRetours, KO-1007): `Retours`, what a defect and a change request become, `Rechercher`,
 * `Ajouter un retour`, and one row per return with its class, who found it and what follows, 10 a page. A trial's return
 * opens the trial's page, another its own page, to classify it there.
 */
export function ReturnsPage({
  version,
  groups,
  onTrial,
  onReturn,
  m,
}: {
  version: string;
  /** The campaign's groups, where a return the team adds belongs. */
  groups: readonly { readonly id: string; readonly title: string }[];
  onTrial(key: string): void;
  onReturn(id: string): void;
  m: Messages;
}) {
  const format = useFormat();
  const { state, reload } = usePageRead<ReturnsRead>("acceptance.returns", {});
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  if (state.kind === "loading") return <SkeletonList label={m["acceptance.load.loading"]()} />;
  if (state.kind === "failed") {
    return (
      <div role="alert" style={ALERT}>
        <span>{m["acceptance.returns.failed"]()}</span>
        <Button onClick={reload}>{m["acceptance.load.retry"]()}</Button>
      </div>
    );
  }
  const data = state.data;
  const wanted = query.trim();
  const shown = searched(data.returns, wanted);
  const view = paginate(shown.length, page, PER_PAGE);
  const date = (at: string) => format.date(at, { day: "numeric", month: "short" });
  // Below the table, where the board leaves room: the board itself draws no way to add a return.
  const add = data.canAdd ? (
    <div style={ADD}>
      <Button onClick={() => setAdding(true)}>{m["acceptance.returns.add"]()}</Button>
    </div>
  ) : null;
  return (
    <div style={COLUMN}>
      <div style={HEAD_ROW}>
        <div style={TITLES}>
          <h1 style={H1}>{m["acceptance.returns.title"]()}</h1>
          <p style={LEAD}>{m["acceptance.returns.lead"]()}</p>
        </div>
        <div style={TOOLS}>
          <div style={SEARCH}>
            <SearchField
              value={query}
              onChange={(value) => {
                setQuery(value);
                setPage(1);
              }}
              label={m["acceptance.returns.search"]()}
              placeholder={m["acceptance.returns.searchPlaceholder"]()}
              clearLabel={m["acceptance.returns.clear"]()}
            />
          </div>
        </div>
      </div>
      {wanted ? (
        <p aria-live="polite" style={LINE}>
          {m["acceptance.returns.found"]({ count: shown.length, query: wanted })}
        </p>
      ) : null}
      {data.total === 0 ? (
        <div style={{ ...CENTER, minBlockSize: 200 }}>
          <p style={NOTICE_TITLE}>{m["acceptance.returns.none"]()}</p>
        </div>
      ) : (
        <>
          <Table<ReturnItemRead>
            className="ko-table--list ko-table--stack"
            label={m["acceptance.returns.label"]({ key: data.campaign.key })}
            rows={shown.slice(view.from - 1, view.to)}
            rowKey={(row) => row.id}
            columns={columns(m, date)}
            onRowClick={(row) => (row.trial ? onTrial(row.trial) : onReturn(row.id))}
          />
          <div style={FOOT}>
            {shown.length > PER_PAGE ? (
              <Pagination
                total={view.total}
                page={view.page}
                perPage={PER_PAGE}
                onPageChange={setPage}
                labels={pagerLabels(m)}
                formatRange={(range) => m["acceptance.table.range"](range)}
              />
            ) : shown.length > 0 ? (
              <p style={{ ...LINE, fontVariantNumeric: "tabular-nums" }}>
                {m["acceptance.table.range"]({ from: view.from, to: view.to, total: view.total })}
              </p>
            ) : null}
            {add}
          </div>
        </>
      )}
      {data.total === 0 ? add : null}
      {adding ? (
        <AddReturnDialog
          version={version}
          groups={groups}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            reload();
          }}
          m={m}
        />
      ) : null}
    </div>
  );
}

/** The returns whose title, words, trial or ticket holds what was typed (the operation's own search, KO-1007). */
const searched = (rows: readonly ReturnItemRead[], query: string): ReturnItemRead[] =>
  searchReturns(
    rows.map((row) => ({
      row,
      title: row.title,
      words: row.words,
      trial: row.trial,
      ticket: row.followUp.kind === "ticket" ? row.followUp.key : null,
    })),
    query,
  ).map((found) => found.row);
