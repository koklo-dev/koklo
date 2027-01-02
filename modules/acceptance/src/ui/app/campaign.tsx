import { Button, Icon, Pagination, paginate, Table, type TableColumn, useFormat } from "@koklo/ui";
import { type CSSProperties, useState } from "react";
import { groupStateOf } from "../../domain/campaign.ts";
import type { OverviewRead } from "../../operations/overview.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { H1, HEAD, LEAD, SECTION_TITLE } from "./styles.ts";
import { clientName, pagerLabels, playersLabel, toneOf } from "./words.ts";

/** The first seven characters of a commit, as GitHub shows it (`a3f9c21`). */
export const shortCommit = (commit: string): string => commit.slice(0, 7);

type Group = OverviewRead["groups"][number];

/** 10 journeys a page: the pager shows past 10 (`1–6 sur 6` alone below). */
const PER_PAGE = 10;

const BOX: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 16,
  boxSizing: "border-box",
  padding: "21px 20px 18px",
  border: "1px solid var(--ko-border)",
  borderRadius: 16,
  marginBlockStart: 15,
};
const BOX_TEXT: CSSProperties = { flex: "1 1 320px", minInlineSize: 0 };
const BOX_TITLE: CSSProperties = { margin: 0, fontSize: 20, fontWeight: 600, lineHeight: "26px" };
const BOX_LEAD: CSSProperties = {
  margin: "6px 0 0",
  fontSize: 15,
  lineHeight: "21px",
  color: "var(--ko-muted)",
};
const SECTION: CSSProperties = { display: "flex", flexDirection: "column", gap: 10 };
/** The page's parts as the boards space them: closer than the window's usual gap. */
const COLUMN: CSSProperties = { display: "flex", flexDirection: "column" };
/** A journey's row is 43 px high on the board. */
const ROW_TITLE: CSSProperties = {
  display: "block",
  lineHeight: "26.1px",
  fontSize: 15,
  fontWeight: 600,
};
const TRACK: CSSProperties = {
  display: "block",
  blockSize: 6,
  borderRadius: 3,
  background: "var(--ko-border)",
  overflow: "hidden",
};
const LINE: CSSProperties = { ...LEAD, fontSize: 14, fontVariantNumeric: "tabular-nums" };

/**
 * What is left before the report (boards FinRecette, FinRecettePret): the client's trials to play and the blocking
 * defects open, with `Voir les retours`; once everything is played and nothing blocks, the button that sends the
 * report to the client: `Voir les retours` opens the returns (KO-1007), the button opens the report, where it is sent
 * (KO-1009).
 */
function LeftCard({
  data,
  onReturns,
  onReport,
  m,
}: {
  data: OverviewRead;
  onReturns(): void;
  onReport(): void;
  m: Messages;
}) {
  const client = clientName(m, data.client);
  if (data.allPlayed) {
    return (
      <section style={BOX} aria-labelledby="acceptance-left">
        <div style={BOX_TEXT}>
          <h2 id="acceptance-left" style={BOX_TITLE}>
            {m["acceptance.overview.readyTitle"]()}
          </h2>
          <p style={BOX_LEAD}>{m["acceptance.overview.readyLead"]()}</p>
        </div>
        {data.canManage && data.report === "ready" ? (
          // A pixel under it keeps the button on whole pixels beside the card's two lines (53 px high).
          <Button variant="primary" style={{ marginBlockEnd: 1 }} onClick={onReport}>
            {m["acceptance.overview.send"]({ client })}
          </Button>
        ) : null}
      </section>
    );
  }
  const parts = [
    ...(data.trials.toDo > 0
      ? [m["acceptance.overview.leftTrials"]({ count: data.trials.toDo, client })]
      : []),
    ...(data.returns.blocking > 0
      ? [m["acceptance.overview.leftBlocking"]({ count: data.returns.blocking })]
      : []),
  ];
  const left = data.totals.total - data.totals.passed;
  const title =
    parts.length === 2
      ? m["acceptance.overview.leftJoin"]({ first: parts[0] ?? "", second: parts[1] ?? "" })
      : (parts[0] ?? m["acceptance.overview.leftChecks"]({ count: left }));
  return (
    <section style={BOX} aria-labelledby="acceptance-left">
      <div style={BOX_TEXT}>
        <h2 id="acceptance-left" style={BOX_TITLE}>
          {title}
        </h2>
        <p style={BOX_LEAD}>
          {m["acceptance.overview.leftLead"]({ both: parts.length === 2 ? "yes" : "no", client })}
        </p>
      </div>
      {data.returns.open > 0 ? (
        <Button onClick={onReturns}>{m["acceptance.overview.seeReturns"]()}</Button>
      ) : null}
    </section>
  );
}

/** `90 vérifications passées sur 96 · 1 échoue · 5 à jouer` and its bar, black while running, green once all pass. */
function ChecksLine({ data, m }: { data: OverviewRead; m: Messages }) {
  const { passed, failed, toPlay, total } = data.totals;
  const line = [
    m["acceptance.overview.checks"]({ passed, total }),
    ...(failed > 0 ? [m["acceptance.overview.failing"]({ count: failed })] : []),
    ...(toPlay > 0 ? [m["acceptance.overview.toPlay"]({ count: toPlay })] : []),
  ].join(" · ");
  const complete = total > 0 && passed === total;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBlockStart: 17 }}>
      <p style={LINE}>{line}</p>
      <span
        role="progressbar"
        aria-label={line}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={passed}
        style={TRACK}
      >
        <span
          style={{
            display: "block",
            blockSize: "100%",
            inlineSize: `${total > 0 ? (passed / total) * 100 : 0}%`,
            borderRadius: 3,
            background: complete ? "var(--ko-green)" : "var(--ko-ink)",
          }}
        />
      </span>
      {data.run ? null : <p style={LINE}>{m["acceptance.overview.noRun"]()}</p>}
    </div>
  );
}

function journeyColumns(m: Messages, client: string | null): TableColumn<Group>[] {
  return [
    {
      id: "group",
      header: <span>{m["acceptance.journeys.group"]()}</span>,
      width: "470px",
      cell: (group) => <span style={ROW_TITLE}>{group.title}</span>,
    },
    {
      id: "checks",
      header: <span>{m["acceptance.journeys.checks"]()}</span>,
      width: "176px",
      cell: (group) => (
        <span style={{ fontSize: 14, color: "var(--ko-muted)" }}>
          {m["acceptance.journeys.count"]({ passed: group.passed, total: group.total })}
        </span>
      ),
    },
    {
      id: "playedBy",
      header: <span>{m["acceptance.journeys.playedBy"]()}</span>,
      width: "216px",
      cell: (group) => (
        <span style={{ fontSize: 14, color: "var(--ko-muted)" }}>
          {playersLabel(m, group.playedBy, client)}
        </span>
      ),
    },
    {
      id: "state",
      header: <span>{m["acceptance.journeys.state"]()}</span>,
      cell: (group) => {
        const state = groupStateOf(group);
        return (
          <span
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: toneOf(state === "running" ? "other" : state),
            }}
          >
            {m["acceptance.journeys.stateLabel"]({ state })}
          </span>
        );
      },
    },
    {
      id: "open",
      header: <span className="ko-visually-hidden">{m["acceptance.journeys.open"]()}</span>,
      width: "50px",
      cell: () => <Icon name="chevron_right" size={20} directional className="ko-table__chevron" />,
    },
  ];
}

/** `Parcours` (board FinRecette): each group with its checks passed, who plays them and its state; a row opens it. */
function Journeys({
  data,
  campaign,
  onGroup,
  m,
}: {
  data: OverviewRead;
  campaign: string;
  onGroup(id: string): void;
  m: Messages;
}) {
  const [page, setPage] = useState(1);
  const view = paginate(data.groups.length, page, PER_PAGE);
  const title = m["acceptance.journeys.title"]();
  return (
    <section aria-label={title} style={{ ...SECTION, gap: 11, marginBlockStart: 16 }}>
      <h2 style={SECTION_TITLE}>{title}</h2>
      <Table<Group>
        className="ko-table--list ko-table--stack"
        label={m["acceptance.journeys.label"]({ key: campaign })}
        rows={data.groups.slice(view.from - 1, view.to)}
        rowKey={(group) => group.id}
        columns={journeyColumns(m, data.client)}
        onRowClick={(group) => onGroup(group.id)}
      />
      {data.groups.length > PER_PAGE ? (
        <Pagination
          total={view.total}
          page={view.page}
          perPage={PER_PAGE}
          onPageChange={setPage}
          labels={pagerLabels(m)}
          formatRange={(shown) => m["acceptance.table.range"](shown)}
        />
      ) : (
        <p style={{ ...LINE, marginBlockStart: -2 }}>
          {m["acceptance.table.range"]({ from: view.from, to: view.to, total: view.total })}
        </p>
      )}
    </section>
  );
}

/**
 * The campaign's overview (boards FinRecette, FinRecettePret, KO-1004): `Recette de v0.1.0` and the campaign's line
 * (its number, its test environment, its commit and its days), what is left before the report, the checks passed out
 * of all with their bar, and `Parcours`, one row per group.
 */
export function CampaignPage({
  version,
  data,
  onGroup,
  onReturns,
  onReport,
  m,
}: {
  version: string;
  data: OverviewRead;
  onGroup(id: string): void;
  onReturns(): void;
  onReport(): void;
  m: Messages;
}) {
  const format = useFormat();
  const campaign = data.campaign;
  if (!campaign) return null;
  const day = (value: string) => format.calendarDate(value, { day: "numeric", month: "short" });
  return (
    <div style={COLUMN}>
      <header style={{ ...HEAD, gap: 2 }}>
        <h1 style={H1}>{m["acceptance.overview.title"]({ version })}</h1>
        <p style={LEAD}>
          {m["acceptance.overview.lead"]({
            key: campaign.key,
            environment: campaign.environment.name,
            commit: shortCommit(campaign.commit),
            from: day(campaign.startsOn),
            to: day(campaign.endsOn),
          })}
        </p>
        {data.canManage ? null : <p style={LEAD}>{m["acceptance.overview.readOnly"]()}</p>}
      </header>
      <LeftCard data={data} onReturns={onReturns} onReport={onReport} m={m} />
      <ChecksLine data={data} m={m} />
      <Journeys data={data} campaign={campaign.key} onGroup={onGroup} m={m} />
    </div>
  );
}
