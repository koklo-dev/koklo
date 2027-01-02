import { readOf, useModuleHost } from "@koklo/shell";
import { Button, Icon, IconButton, SkeletonList, Table, type TableColumn } from "@koklo/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ProposalRead } from "../../operations/read-proposal.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { OpenForm } from "./open-form.tsx";
import {
  ALERT,
  CARD,
  CARD_LEAD,
  CARD_TEXT,
  CARD_TITLE,
  CELL,
  CELL_MUTED,
  CELL_STRONG,
  H1,
  HEAD,
  LEAD,
  ROW_ACTIONS,
  SECTION_TITLE,
} from "./styles.ts";
import { TrialDialog } from "./trial-dialog.tsx";

type Proposal = NonNullable<ProposalRead["proposal"]>;
type Trial = Proposal["trials"][number];

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly data: ProposalRead };

/** `acceptance.proposal` for the version the window follows, read again when something of the acceptance changed. */
function useProposal(version: string) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<ProposalRead>("acceptance.proposal", { projectId, versionId: version }).then(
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

/** Koklo's proposal being asked, once, when the page opens on a built version without one. */
type Proposing =
  | { readonly kind: "idle" }
  | { readonly kind: "running" }
  | { readonly kind: "failed" }
  | { readonly kind: "done"; readonly naming: "koklo" | "rules" | "failed" };

/** What the dialog edits: a trial, a new one, or nothing. */
type Editing = { readonly trial: Trial | null } | null;

function columnsOf(
  m: Messages,
  canManage: boolean,
  onEdit: (trial: Trial) => void,
  onRemove: (trial: Trial) => void,
): TableColumn<Trial>[] {
  return [
    {
      id: "trial",
      header: m["acceptance.proposal.trial"](),
      cell: (trial) => (
        <span style={CELL}>
          <span style={CELL_MUTED}>{`${trial.key} · `}</span>
          <span style={CELL_STRONG}>{trial.title}</span>
        </span>
      ),
    },
    {
      id: "group",
      header: m["acceptance.proposal.group"](),
      width: "30%",
      cell: (trial) => <span style={CELL}>{trial.group.title ?? trial.group.id}</span>,
    },
    {
      id: "duration",
      header: m["acceptance.proposal.duration"](),
      width: "96px",
      cell: (trial) => (
        <span style={CELL}>{m["acceptance.proposal.minutes"]({ minutes: trial.minutes })}</span>
      ),
    },
    ...(canManage
      ? [
          {
            id: "actions",
            header: (
              <span className="ko-visually-hidden">{m["acceptance.proposal.actions"]()}</span>
            ),
            width: "96px",
            cell: (trial: Trial) => (
              <span style={ROW_ACTIONS}>
                <IconButton
                  icon="edit"
                  size="sm"
                  label={m["acceptance.proposal.edit"]({ trial: trial.key })}
                  onClick={() => onEdit(trial)}
                />
                <IconButton
                  icon="delete"
                  size="sm"
                  label={m["acceptance.proposal.remove"]({ trial: trial.key })}
                  onClick={() => onRemove(trial)}
                />
              </span>
            ),
          },
        ]
      : []),
  ];
}

/**
 * The campaign Koklo proposes (KO-1002; no board draws it: built with the app's parts, like the Tickets' breakdown):
 * `Recette de v0.1.0`, Koklo's card (`Koklo propose la campagne R-1`, its scenarios and trials), the client's trials,
 * each editable or removable, `Ajouter un essai`, then the test version, the end date, the repository and the commit,
 * and `Ouvrir la campagne R-1`. Opened without a proposal, it asks Koklo for one when the person may open the campaign.
 */
export function ProposalPage({
  version,
  onOpened,
  m,
}: {
  version: string;
  canManage: boolean;
  onOpened(): void;
  m: Messages;
}) {
  const { projectId, call, changed, proposalErrorText } = useModuleHost();
  const { state, reload } = useProposal(version);
  const [proposing, setProposing] = useState<Proposing>({ kind: "idle" });
  const [editing, setEditing] = useState<Editing>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const data = state.kind === "read" ? state.data : undefined;
  const mustPropose =
    data !== undefined &&
    data.proposal === null &&
    data.openCampaign === null &&
    data.built &&
    data.canManage &&
    proposing.kind === "idle";

  const propose = useCallback(() => {
    setProposing({ kind: "running" });
    call<{ naming: "koklo" | "rules" | "failed" }>("acceptance.proposeCampaign", {
      projectId,
      versionId: version,
    }).then(
      (out) => {
        setProposing({ kind: "done", naming: out.naming });
        changed?.();
        reload();
      },
      () => setProposing({ kind: "failed" }),
    );
  }, [call, changed, reload, projectId, version]);

  useEffect(() => {
    if (mustPropose) propose();
  }, [mustPropose, propose]);

  const saved = () => {
    setEditing(null);
    changed?.();
    reload();
  };
  const remove = (trial: Trial) => {
    setFailure(null);
    call("acceptance.removeTrial", { projectId, versionId: version, trial: trial.key }).then(
      saved,
      (error: unknown) =>
        setFailure(proposalErrorText(error) ?? m["acceptance.proposal.removeFailed"]()),
    );
  };

  const head = (
    <header style={HEAD}>
      <h1 style={H1}>{m["acceptance.proposal.title"]({ version })}</h1>
    </header>
  );
  if (state.kind === "failed") {
    return (
      <>
        {head}
        <div role="alert" style={ALERT}>
          <span>{m["acceptance.load.failed"]()}</span>
          <Button onClick={reload}>{m["acceptance.load.retry"]()}</Button>
        </div>
      </>
    );
  }
  if (!data || proposing.kind === "running" || mustPropose) {
    return (
      <>
        {head}
        <SkeletonList
          label={!data ? m["acceptance.load.loading"]() : m["acceptance.proposal.proposing"]()}
          rows={6}
        />
      </>
    );
  }
  const proposal = data.proposal;
  if (!proposal) {
    return (
      <>
        {head}
        {proposing.kind === "failed" ? (
          <div role="alert" style={ALERT}>
            <span>{m["acceptance.proposal.failed"]()}</span>
            <Button onClick={propose}>{m["acceptance.load.retry"]()}</Button>
          </div>
        ) : (
          <p style={LEAD}>{m["acceptance.proposal.readOnly"]()}</p>
        )}
      </>
    );
  }
  const client = data.client ?? m["acceptance.client.word"]();
  return (
    <>
      {head}
      <section style={CARD}>
        <Icon name="auto_awesome" size={22} style={{ color: "var(--ko-koklo-text)" }} />
        <div style={CARD_TEXT}>
          <p style={CARD_TITLE}>{m["acceptance.proposal.cardTitle"]({ key: data.nextKey })}</p>
          <p style={CARD_LEAD}>
            {m["acceptance.proposal.cardLead"]({
              scenarios: proposal.scenarios,
              trials: proposal.trials.length,
              client,
            })}
          </p>
        </div>
        {data.canManage ? (
          <Button onClick={propose}>{m["acceptance.proposal.again"]()}</Button>
        ) : null}
      </section>
      {proposal.namedBy === "rules" ? (
        <p role="status" style={LEAD}>
          {m["acceptance.proposal.rules"]()}
        </p>
      ) : null}
      <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 style={SECTION_TITLE}>{m["acceptance.proposal.trials"]({ client })}</h2>
        <Table<Trial>
          className="ko-table--list"
          label={m["acceptance.proposal.trials"]({ client })}
          rows={proposal.trials}
          rowKey={(trial) => trial.key}
          columns={columnsOf(m, data.canManage, (trial) => setEditing({ trial }), remove)}
          empty={<p style={LEAD}>{m["acceptance.proposal.noTrial"]()}</p>}
        />
        {failure ? (
          <p role="alert" style={{ ...LEAD, color: "var(--ko-danger-text)" }}>
            {failure}
          </p>
        ) : null}
        {data.canManage ? (
          <div>
            <Button icon="add" onClick={() => setEditing({ trial: null })}>
              {m["acceptance.proposal.add"]()}
            </Button>
          </div>
        ) : null}
      </section>
      {data.canManage ? (
        <OpenForm version={version} data={data} client={client} onOpened={onOpened} m={m} />
      ) : (
        <p style={LEAD}>{m["acceptance.proposal.readOnly"]()}</p>
      )}
      {editing ? (
        <TrialDialog
          version={version}
          trial={editing.trial}
          groups={data.groups}
          onClose={() => setEditing(null)}
          onSaved={saved}
          m={m}
        />
      ) : null}
    </>
  );
}
