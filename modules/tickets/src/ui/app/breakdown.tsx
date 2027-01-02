import type { bindMessages } from "@koklo/kit";
import { readOf, useModuleHost } from "@koklo/shell";
import {
  Button,
  Icon,
  Pagination,
  paginate,
  SkeletonList,
  Table,
  type TableColumn,
  useFormat,
} from "@koklo/ui";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { ticketsMessages } from "../../messages.ts";
import type { BreakdownRead } from "../../operations/breakdown.ts";
import {
  ALERT,
  CARD,
  CARD_LEAD,
  CARD_TEXT,
  CARD_TITLE,
  CELL,
  CELL_MUTED,
  CELL_STRONG,
  CENTER,
  ELLIPSIS,
  H1,
  HEAD,
  HEADER,
  LEAD,
  NOTICE_TITLE,
  RAISED,
  ROW,
} from "./styles.ts";

type Messages = ReturnType<typeof bindMessages<typeof ticketsMessages>>;
type Proposal = NonNullable<BreakdownRead["proposal"]>;
type Row = Proposal["tickets"][number];

/** 10 proposed tickets a page (board FinTicketsDecoupage: `1–10 sur 14`). */
const PER_PAGE = 10;

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly data: BreakdownRead };

/** `tickets.breakdown` for the version the window follows, read again when something changed. */
function useBreakdown(version: string) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<BreakdownRead>("tickets.breakdown", { projectId, versionId: version }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      () =>
        mine === latest.current &&
        setState((before) => (before.kind === "read" ? before : { kind: "failed" })),
    );
  }, [read, projectId, version]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}

/** Koklo's proposal being asked, once, when the window opens on a signed version without one. */
type Proposing =
  | { readonly kind: "idle" }
  | { readonly kind: "running" }
  | { readonly kind: "nothing" }
  | { readonly kind: "failed" }
  | { readonly kind: "done"; readonly naming: "koklo" | "rules" | "failed" };

function columnsOf(m: Messages, version: string): TableColumn<Row>[] {
  return [
    {
      id: "key",
      header: <span style={HEADER}>{m["tickets.table.number"]()}</span>,
      kind: "id",
      width: "102px",
      cell: (row) => <span style={{ ...ROW, ...CELL_MUTED, ...RAISED }}>{row.key}</span>,
    },
    {
      id: "ticket",
      header: <span style={HEADER}>{m["tickets.table.ticket"]()}</span>,
      width: "492px",
      cell: (row) => (
        <span style={{ ...CELL, ...ELLIPSIS, ...ROW }}>
          <span style={CELL_STRONG}>{row.title}</span>
          <span style={CELL_MUTED}>
            {" · "}
            {m["tickets.table.features"]({ count: row.features.length })}
          </span>
        </span>
      ),
    },
    {
      id: "screen",
      header: <span style={HEADER}>{m["tickets.table.screen"]()}</span>,
      width: "246px",
      cell: (row) => (
        <span style={{ ...CELL, ...ELLIPSIS, ...ROW, ...RAISED }}>
          {row.screen
            ? m["tickets.table.screenCell"]({ id: row.screen.id, title: row.screen.title ?? "" })
            : m["tickets.table.noScreen"]()}
        </span>
      ),
    },
    {
      id: "version",
      header: <span style={HEADER}>{m["tickets.table.version"]()}</span>,
      width: "92px",
      cell: () => (
        <span style={{ ...CELL, ...ROW, ...RAISED }}>
          {m["tickets.table.versionCell"]({ version })}
        </span>
      ),
    },
    {
      id: "sprint",
      header: <span style={HEADER}>{m["tickets.table.sprint"]()}</span>,
      cell: (row) => (
        <span style={{ ...CELL, ...ROW, ...RAISED }}>
          {m["tickets.sidebar.sprint"]({ number: row.sprint })}
        </span>
      ),
    },
  ];
}

/** The proposal's tickets, 10 a page, with the shared pagination. */
function ProposalTable({
  proposal,
  version,
  m,
}: {
  proposal: Proposal;
  version: string;
  m: Messages;
}) {
  const [page, setPage] = useState(1);
  const view = paginate(proposal.tickets.length, page, PER_PAGE);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Table<Row>
        className="ko-table--list"
        label={m["tickets.table.label"]({ version })}
        rows={proposal.tickets.slice(view.from - 1, view.to)}
        rowKey={(row) => row.key}
        columns={columnsOf(m, version)}
      />
      <Pagination
        total={view.total}
        page={view.page}
        perPage={PER_PAGE}
        onPageChange={setPage}
        labels={{
          navigation: m["tickets.table.pages"](),
          previous: m["tickets.table.previous"](),
          next: m["tickets.table.next"](),
          page: (number) => m["tickets.table.page"]({ page: number }),
        }}
        formatRange={(range) => m["tickets.table.range"](range)}
      />
    </div>
  );
}

/**
 * The breakdown page (KO-902, board FinTicketsDecoupage): `Découper v0.1.0 en tickets`, who signed the version and what
 * it holds, Koklo's proposal in its violet card with `Créer les 14 tickets`, then the proposed tickets 10 a page. Opened
 * on a signed version without a proposal, it asks Koklo for one (`tickets.proposeBreakdown`) when the person may create tickets;
 * a Designer reads the proposal and creates nothing.
 */
export function BreakdownPage({
  version,
  onCreated,
  m,
}: {
  version: string;
  onCreated(): void;
  m: Messages;
}) {
  const host = useModuleHost();
  const { projectId, call, errorOf, changed, proposalErrorText } = host;
  const { state, reload } = useBreakdown(version);
  const [proposing, setProposing] = useState<Proposing>({ kind: "idle" });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const data = state.kind === "read" ? state.data : undefined;
  const mustPropose =
    data !== undefined &&
    data.proposal === null &&
    !data.brokenDown &&
    data.canManage &&
    proposing.kind === "idle";

  const propose = useCallback(() => {
    setProposing({ kind: "running" });
    call<{ naming: "koklo" | "rules" | "failed" }>("tickets.proposeBreakdown", {
      projectId,
      versionId: version,
    }).then(
      (out) => {
        setProposing({ kind: "done", naming: out.naming });
        changed?.();
        reload();
      },
      (error: unknown) => {
        const key = errorOf(error)?.key;
        setProposing({ kind: key === "tickets.error.nothingToBreakDown" ? "nothing" : "failed" });
        // Someone else proposed or created meanwhile: what they did is read.
        if (key === "tickets.error.alreadyBrokenDown") reload();
      },
    );
  }, [call, errorOf, changed, reload, projectId, version]);

  useEffect(() => {
    if (mustPropose) propose();
  }, [mustPropose, propose]);

  const create = () => {
    setCreating(true);
    setCreateError(null);
    call("tickets.create", { projectId, versionId: version }).then(
      () => {
        setCreating(false);
        changed?.();
        onCreated();
      },
      (error: unknown) => {
        setCreating(false);
        setCreateError(proposalErrorText(error) ?? m["tickets.breakdown.createFailed"]());
        reload();
      },
    );
  };

  const head = (lead?: string) => (
    <div style={{ ...HEAD, gap: 2 }}>
      <h1 style={H1}>{m["tickets.breakdown.title"]({ version })}</h1>
      {lead ? <p style={LEAD}>{lead}</p> : null}
    </div>
  );

  if (state.kind === "failed") {
    return (
      <>
        {head()}
        <div role="alert" style={ALERT}>
          <span>{m["tickets.load.failed"]()}</span>
          <Button onClick={reload}>{m["tickets.load.retry"]()}</Button>
        </div>
      </>
    );
  }
  if (!data || proposing.kind === "running" || mustPropose) {
    const label =
      proposing.kind === "running" || mustPropose
        ? m["tickets.breakdown.proposing"]()
        : m["tickets.load.loading"]();
    return (
      <>
        {head()}
        <SkeletonList label={label} rows={6} />
      </>
    );
  }
  if (proposing.kind === "nothing") {
    return (
      <div style={CENTER}>
        <h1 style={NOTICE_TITLE}>{m["tickets.breakdown.nothing"]()}</h1>
        <p style={{ ...LEAD, maxInlineSize: 420 }}>
          {m["tickets.breakdown.nothingLead"]({ version })}
        </p>
      </div>
    );
  }
  if (data.brokenDown) {
    return (
      <>
        {head(m["tickets.breakdown.done"]({ version }))}
        <div>
          <Button variant="primary" onClick={onCreated}>
            {m["tickets.breakdown.openSprints"]()}
          </Button>
        </div>
      </>
    );
  }
  const proposal = data.proposal;
  if (!proposal) {
    return (
      <>
        {head()}
        {proposing.kind === "failed" ? (
          <div role="alert" style={ALERT}>
            <span>{m["tickets.breakdown.failed"]()}</span>
            <Button onClick={propose}>{m["tickets.load.retry"]()}</Button>
          </div>
        ) : (
          <p style={LEAD}>
            {m["tickets.breakdown.waiting"]()} {m["tickets.breakdown.readOnly"]()}
          </p>
        )}
      </>
    );
  }
  return (
    <ProposalView
      data={data}
      proposal={proposal}
      version={version}
      notice={proposing.kind === "done" && proposing.naming === "failed"}
      creating={creating}
      createError={createError}
      onCreate={create}
      head={head}
      m={m}
    />
  );
}

/** Who signed the version and when (`Signée par Marie le 9 févr.`), then what the proposal covers. */
function leadOf(
  data: BreakdownRead,
  proposal: Proposal,
  date: (at: string) => string,
  m: Messages,
) {
  const counts = m["tickets.breakdown.counts"]({
    features: proposal.features,
    screens: proposal.screens,
  });
  const signature = data.signature;
  if (!signature) return counts;
  const signed = signature.by
    ? m["tickets.breakdown.signed"]({
        name: signature.by.trim().split(/\s+/)[0] ?? signature.by,
        date: date(signature.at),
      })
    : m["tickets.breakdown.signedNoName"]({ date: date(signature.at) });
  return `${signed} · ${counts}`;
}

/** The proposal: the lead, Koklo's violet card with `Créer les 14 tickets`, and the proposed tickets. */
function ProposalView({
  data,
  proposal,
  version,
  notice,
  creating,
  createError,
  onCreate,
  head,
  m,
}: {
  data: BreakdownRead;
  proposal: Proposal;
  version: string;
  notice: boolean;
  creating: boolean;
  createError: string | null;
  onCreate(): void;
  head(lead?: string): ReactNode;
  m: Messages;
}) {
  const format = useFormat();
  const date = (at: string) => format.date(at, { day: "numeric", month: "short" });
  return (
    <>
      {head(leadOf(data, proposal, date, m))}
      <div style={{ display: "flex", flexDirection: "column", gap: 13, marginBlockStart: -12 }}>
        {notice ? (
          <p role="status" style={LEAD}>
            {m["tickets.breakdown.namingFailed"]()}
          </p>
        ) : null}
        <section style={CARD}>
          <Icon name="auto_awesome" size={22} style={{ color: "var(--ko-koklo-text)" }} />
          <div style={CARD_TEXT}>
            <p style={CARD_TITLE}>
              {m["tickets.breakdown.cardTitle"]({
                tickets: proposal.tickets.length,
                sprints: proposal.sprints,
              })}
            </p>
            <p style={CARD_LEAD}>{m["tickets.breakdown.cardLead"]()}</p>
          </div>
          {data.canManage ? (
            <Button variant="primary" onClick={onCreate} disabled={creating}>
              {creating
                ? m["tickets.breakdown.creating"]()
                : m["tickets.breakdown.create"]({ count: proposal.tickets.length })}
            </Button>
          ) : null}
        </section>
        {createError ? (
          <p role="alert" style={{ ...LEAD, color: "var(--ko-danger-text)" }}>
            {createError}
          </p>
        ) : null}
        <ProposalTable proposal={proposal} version={version} m={m} />
      </div>
    </>
  );
}
