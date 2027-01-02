import { Icon, Pagination, paginate, Table } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useState } from "react";
import type { TrialsRead } from "../../operations/client-trials.ts";
import {
  type ClientTrial,
  H1,
  H2,
  type Messages,
  MUTED,
  NARROW,
  ROW,
  RoundButton,
  STRONG,
  shownAddress,
  stateColor,
  TrialStateWord,
  type TrialsGroup,
} from "./trials-parts.tsx";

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
const CARD: CSSProperties = {
  ...ROW,
  gap: 14,
  boxSizing: "border-box",
  minBlockSize: 70,
  padding: "10px 16px 10px 18px",
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
};

/**
 * `Vue d’ensemble` (board FinMarieEssaisAccueil): until when she tries and how many trials she played, the test version
 * with `Ouvrir` (a new tab), then what her site will do, group by group, with her trials played and their state.
 */
export function OverviewPage({
  data,
  campaign,
  endsOn,
  done = null,
  onGroup,
  m,
}: {
  data: TrialsRead;
  /** The card once every trial is played (KO-1010), above the test version. */
  done?: ReactNode;
  campaign: NonNullable<TrialsRead["campaign"]>;
  /** `3 mars`, in her time zone. */
  endsOn: string;
  onGroup(id: string): void;
  m: Messages;
}) {
  const { environment } = campaign;
  const details = [shownAddress(environment.url), environment.note].filter(Boolean).join(" · ");
  return (
    <div style={{ ...NARROW, display: "flex", flexDirection: "column" }}>
      <h1 style={{ ...H1, marginBlockStart: 2 }}>{m["acceptance.client.title"]()}</h1>
      <p style={{ ...ROW, gap: 8, margin: "6px 0 0", fontSize: 15 }}>
        <Icon name="event" size={18} />
        <span>
          <strong style={STRONG}>{m["acceptance.client.until"]({ date: endsOn })}</strong>
          <span style={{ color: "var(--ko-muted)" }}>
            {" · "}
            {m["acceptance.client.played"]({ played: data.played, total: data.total })}
          </span>
        </span>
      </p>
      {done}
      <div style={{ ...CARD, marginBlockStart: 17 }}>
        <Icon name="science" size={22} style={{ flex: "none", color: "var(--ko-muted)" }} />
        <span style={{ flex: 1, minInlineSize: 0, lineHeight: "20px" }}>
          <strong style={{ ...STRONG, display: "block", fontSize: 15, marginBlockStart: 1 }}>
            {m["acceptance.client.testVersion"]()}
          </strong>
          <span style={{ ...CELL_LINE, marginBlockStart: -1, overflowWrap: "anywhere" }}>
            {details}
          </span>
        </span>
        {/* A link drawn as the secondary button: the test version opens in a new tab. */}
        <a
          className="ko-button ko-button--secondary ko-button--md"
          href={environment.url}
          target="_blank"
          rel="noopener noreferrer"
          title={m["acceptance.client.openLabel"]()}
          style={{ textDecoration: "none" }}
        >
          <Icon name="open_in_new" size={18} />
          {m["acceptance.client.open"]()}
        </a>
      </div>
      <h2 style={{ ...H2, marginBlockStart: 16, marginBlockEnd: 10 }}>
        {m["acceptance.client.groups"]()}
      </h2>
      <Table<TrialsGroup>
        label={m["acceptance.client.groupsTable"]()}
        rows={data.groups}
        rowKey={(group) => group.id}
        onRowClick={(group) => onGroup(group.id)}
        columns={[
          {
            id: "group",
            header: head(m["acceptance.client.colGroup"]()),
            width: "50%",
            cell: (group) => (
              // A little taller than the Table's line, as the board's rows (41 px).
              <strong
                style={{
                  ...STRONG,
                  display: "block",
                  fontSize: 15,
                  paddingInlineStart: 2,
                  paddingBlock: 0.75,
                }}
              >
                {group.title}
              </strong>
            ),
          },
          {
            id: "trials",
            header: head(m["acceptance.client.colTrials"]()),
            width: "24.5%",
            cell: (group) => (
              <span style={{ fontSize: 14, color: "var(--ko-muted)" }}>
                {m["acceptance.client.groupPlayed"]({ played: group.played, total: group.total })}
              </span>
            ),
          },
          {
            id: "state",
            header: head(m["acceptance.client.colState"]()),
            cell: (group) => (
              <strong style={{ ...STRONG, fontSize: 14, color: stateColor(group.state) }}>
                {m["acceptance.client.groupState"]({ state: group.state })}
              </strong>
            ),
          },
          {
            id: "open",
            header: <span className="ko-visually-hidden">{m["acceptance.client.colOpen"]()}</span>,
            width: "56px",
            cell: () => CHEVRON,
          },
        ]}
      />
      <p style={{ ...MUTED, fontSize: 14, marginBlockStart: 10, paddingInlineStart: 1 }}>
        {m["acceptance.client.range"]({
          from: data.groups.length === 0 ? 0 : 1,
          to: data.groups.length,
          total: data.groups.length,
        })}
      </p>
    </div>
  );
}

/** Ten trials a page, as the board shows them. */
const PER_PAGE = 10;

/**
 * A group (board FinMarieEssaisGroupe): back, its title, her trials played and its summary as she read it, then its
 * trials with their minutes and state, ten a page.
 */
export function GroupPage({
  group,
  onBack,
  onTrial,
  m,
}: {
  group: TrialsGroup;
  onBack(): void;
  /** Opens a trial by its place in the group, from 0. */
  onTrial(index: number): void;
  m: Messages;
}) {
  const [page, setPage] = useState(1);
  const view = paginate(group.trials.length, page, PER_PAGE);
  const rows = group.trials.map((trial, index) => ({ trial, index }));
  const shown = rows.slice(view.from === 0 ? 0 : view.from - 1, view.to);
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ ...ROW, alignItems: "flex-start", gap: 14, flexWrap: "wrap" }}>
        <span style={{ marginBlockStart: 12 }}>
          <RoundButton
            icon="chevron_left"
            directional
            label={m["acceptance.client.back"]()}
            onClick={onBack}
          />
        </span>
        <div style={{ flex: "1 1 320px", minInlineSize: 0 }}>
          <h1 style={{ ...H1, marginBlockStart: 3 }}>{group.title}</h1>
          <p style={{ ...MUTED, fontSize: 15, marginBlockStart: 5 }}>
            <span style={{ color: "var(--ko-text)" }}>
              {m["acceptance.client.groupPlayed"]({ played: group.played, total: group.total })}
            </span>
            {group.description ? ` · ${group.description}` : ""}
          </p>
        </div>
      </div>
      <div style={{ marginBlockStart: 14 }}>
        <Table<{ trial: ClientTrial; index: number }>
          label={m["acceptance.client.trialsTable"]({ group: group.title })}
          rows={shown}
          rowKey={({ trial }) => trial.key}
          onRowClick={({ index }) => onTrial(index)}
          columns={[
            {
              id: "trial",
              header: head(m["acceptance.client.colTrial"]()),
              width: "74%",
              cell: ({ trial }) => (
                // Two lines in a row of the board's 60 px.
                <span style={{ display: "block", paddingInlineStart: 2, paddingBlock: "3px 2px" }}>
                  <strong style={{ ...STRONG, display: "block", fontSize: 15, lineHeight: "18px" }}>
                    {trial.title}
                  </strong>
                  <span style={{ ...CELL_LINE, lineHeight: "20px" }}>
                    {m["acceptance.client.minutes"]({ minutes: trial.minutes })}
                  </span>
                </span>
              ),
            },
            {
              id: "state",
              header: head(m["acceptance.client.colState"]()),
              cell: ({ trial }) => <TrialStateWord state={trial.state} m={m} />,
            },
            {
              id: "open",
              header: (
                <span className="ko-visually-hidden">{m["acceptance.client.colOpen"]()}</span>
              ),
              width: "48px",
              cell: () => CHEVRON,
            },
          ]}
        />
      </div>
      {group.trials.length > 0 ? (
        <div style={{ marginBlockStart: 15 }}>
          <Pagination
            total={view.total}
            page={view.page}
            perPage={PER_PAGE}
            onPageChange={setPage}
            labels={{
              navigation: m["acceptance.client.pages"](),
              previous: m["acceptance.client.previousPage"](),
              next: m["acceptance.client.nextPage"](),
              page: (number: number) => m["acceptance.client.page"]({ page: number }),
            }}
            formatRange={(range) => m["acceptance.client.range"](range)}
          />
        </div>
      ) : null}
    </div>
  );
}
