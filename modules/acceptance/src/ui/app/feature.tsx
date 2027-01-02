import { useModuleHost, useShell, WindowBreadcrumb } from "@koklo/shell";
import {
  Button,
  IconButton,
  ReasonDialog,
  SkeletonList,
  Table,
  type TableColumn,
  useFormat,
} from "@koklo/ui";
import { type CSSProperties, useEffect, useState } from "react";
import { NOTE_MAX } from "../../domain/results.ts";
import type { FeatureRead } from "../../operations/pages.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { shortCommit } from "./campaign.tsx";
import { usePageRead } from "./read.ts";
import { ALERT, CENTER, H1, LEAD, NOTICE_TITLE } from "./styles.ts";
import { toneOf } from "./words.ts";

type Scenario = FeatureRead["scenarios"][number];

/** The page's parts as the board spaces them (16 px). */
const COLUMN: CSSProperties = { display: "flex", flexDirection: "column", gap: 16 };
const HEAD_ROW: CSSProperties = { display: "flex", alignItems: "center", gap: 14 };
/** A scenario's row is 45 px high on the board. */
const TEXT: CSSProperties = { display: "block", paddingBlock: 3.65, fontSize: 15 };
const TITLES: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 2,
  minInlineSize: 0,
};
const ID: CSSProperties = { fontFamily: "var(--ko-font-mono)", fontSize: 13 };
const NOTE: CSSProperties = { display: "block", fontSize: 13, color: "var(--ko-muted)" };
const RESULT: CSSProperties = { fontSize: 14, fontWeight: 600 };
const ACTIONS: CSSProperties = { display: "flex", gap: 6, flexWrap: "wrap" };

/** `F-016 · 6 scénarios joués automatiquement le 25 févr. sur le commit a3f9c21`, or who else played them. */
function leadOf(m: Messages, data: FeatureRead, day: (iso: string) => string): string {
  const count = data.scenarios.length;
  const team = data.scenarios.filter((scenario) => scenario.playedBy === "team").length;
  const feature = data.feature.id;
  if (team === count) return m["acceptance.feature.leadTeam"]({ feature, count });
  if (!data.played) return m["acceptance.feature.leadNoRun"]({ feature, count });
  const played = { date: day(data.played.at), commit: shortCommit(data.played.commit) };
  if (team === 0) return m["acceptance.feature.leadCi"]({ feature, count, ...played });
  return m["acceptance.feature.leadMixed"]({ feature, count, ci: count - team, team, ...played });
}

function resultCell(
  m: Messages,
  scenario: Scenario,
  canRecord: boolean,
  record: (scenario: Scenario, result: "passed" | "failed") => void,
) {
  const label = m["acceptance.feature.resultLabel"]({ result: scenario.result });
  const color = toneOf(scenario.result === "to_play" ? "other" : scenario.result);
  const said = <span style={{ ...RESULT, color }}>{label}</span>;
  if (scenario.playedBy !== "team" || !canRecord) return said;
  return (
    <span style={ACTIONS}>
      {scenario.result === "to_play" ? null : said}
      <Button
        size="sm"
        aria-label={m["acceptance.feature.passLabel"]({ scenario: scenario.id })}
        aria-pressed={scenario.result === "passed"}
        onClick={() => record(scenario, "passed")}
      >
        {m["acceptance.feature.pass"]()}
      </Button>
      <Button
        size="sm"
        aria-label={m["acceptance.feature.failLabel"]({ scenario: scenario.id })}
        aria-pressed={scenario.result === "failed"}
        onClick={() => record(scenario, "failed")}
      >
        {m["acceptance.feature.fail"]()}
      </Button>
    </span>
  );
}

function columns(
  m: Messages,
  data: FeatureRead,
  record: (scenario: Scenario, result: "passed" | "failed") => void,
): TableColumn<Scenario>[] {
  return [
    {
      id: "scenario",
      header: <span>{m["acceptance.feature.scenario"]()}</span>,
      width: "136px",
      cell: (scenario) => <span style={ID}>{scenario.id}</span>,
    },
    {
      id: "checked",
      header: <span>{m["acceptance.feature.checked"]()}</span>,
      cell: (scenario) => (
        <span style={TEXT}>
          {scenario.text}
          {scenario.playedBy === "team" ? (
            <span style={NOTE}>
              {[m["acceptance.feature.byTeam"](), scenario.note].filter(Boolean).join(" · ")}
            </span>
          ) : null}
          {scenario.returned ? (
            <span style={NOTE}>{m["acceptance.feature.returned"]()}</span>
          ) : null}
        </span>
      ),
    },
    {
      id: "result",
      header: <span>{m["acceptance.feature.result"]()}</span>,
      width: "220px",
      cell: (scenario) => resultCell(m, scenario, data.canRecord, record),
    },
  ];
}

/**
 * A feature's scenarios (board FinRecetteScenarios, KO-1004): one per criterion with the criterion's text as signed and
 * its result; on a scenario the team plays, `Passé` and `Échoué` (with a word of what fails) record it
 * (`acceptance.recordResult`, KO-1003). The footnote says where the results come from.
 */
export function FeaturePage({
  feature,
  campaignLabel,
  onCampaign,
  onGroup,
  onRead,
  m,
}: {
  feature: string;
  campaignLabel: string;
  onCampaign(): void;
  onGroup(id: string): void;
  /** Tells the window the feature's group once read, for its sidebar. */
  onRead?(group: string): void;
  m: Messages;
}) {
  const host = useModuleHost();
  const { layer } = useShell();
  const format = useFormat();
  const { state, setState, reload } = usePageRead<FeatureRead>("acceptance.feature", { feature });
  const [failing, setFailing] = useState<Scenario | null>(null);
  const [error, setError] = useState<string | null>(null);
  const day = (iso: string) => format.date(iso, { day: "numeric", month: "short" });

  const send = async (scenario: Scenario, result: "passed" | "failed", note?: string) => {
    await host.call("acceptance.recordResult", {
      projectId: host.projectId,
      ...(host.version ? { versionId: host.version } : {}),
      scenario: scenario.id,
      result,
      ...(note ? { note } : {}),
    });
    setState((before) =>
      before.kind === "read"
        ? {
            kind: "read",
            data: {
              ...before.data,
              scenarios: before.data.scenarios.map((row) =>
                row.id === scenario.id ? { ...row, result, note: note ?? null } : row,
              ),
            },
          }
        : before,
    );
  };
  const record = (scenario: Scenario, result: "passed" | "failed") => {
    setError(null);
    if (result === "failed") {
      setFailing(scenario);
      return;
    }
    send(scenario, "passed").catch(() => setError(m["acceptance.feature.recordFailed"]()));
  };

  const data = state.kind === "read" ? state.data : null;
  const groupId = data?.group.id;
  useEffect(() => {
    if (groupId) onRead?.(groupId);
  }, [groupId, onRead]);
  const trail = (
    <WindowBreadcrumb
      label={m["acceptance.trail.label"]()}
      items={[
        { id: "campaign", label: campaignLabel, onSelect: onCampaign },
        ...(data
          ? [
              {
                id: "group",
                label: data.group.title,
                onSelect: () => onGroup(data.group.id),
              },
            ]
          : []),
        { id: "feature", label: data?.feature.id ?? feature },
      ]}
    />
  );
  const back = (
    <IconButton
      icon="chevron_left"
      directional
      variant="outline"
      label={m["acceptance.feature.back"]({ group: data?.group.title ?? campaignLabel })}
      onClick={() => (data ? onGroup(data.group.id) : onCampaign())}
    />
  );
  if (state.kind === "loading") {
    return (
      <>
        {trail}
        <SkeletonList label={m["acceptance.load.loading"]()} />
      </>
    );
  }
  if (state.kind === "failed") {
    return (
      <>
        {trail}
        {state.key === "acceptance.error.noFeature" ? (
          <div style={CENTER}>
            <h1 style={NOTICE_TITLE}>{m["acceptance.feature.notFound"]()}</h1>
            <Button variant="primary" onClick={onCampaign}>
              {m["acceptance.group.back"]()}
            </Button>
          </div>
        ) : (
          <div role="alert" style={ALERT}>
            <span>{m["acceptance.feature.failed"]()}</span>
            <Button onClick={reload}>{m["acceptance.load.retry"]()}</Button>
          </div>
        )}
      </>
    );
  }
  const read = state.data;
  return (
    <div style={COLUMN}>
      {trail}
      <div style={HEAD_ROW}>
        {back}
        <div style={TITLES}>
          <h1 style={H1}>{read.feature.title}</h1>
          <p style={LEAD}>{leadOf(m, read, day)}</p>
        </div>
      </div>
      {error ? (
        <p role="alert" style={{ ...LEAD, color: "var(--ko-red-text)" }}>
          {error}
        </p>
      ) : null}
      <Table<Scenario>
        className="ko-table--list ko-table--stack"
        label={m["acceptance.feature.label"]({ feature: read.feature.id })}
        rows={read.scenarios}
        rowKey={(scenario) => scenario.id}
        columns={columns(m, read, record)}
      />
      <p style={{ ...LEAD, fontSize: 14 }}>{m["acceptance.feature.footnote"]()}</p>
      <ReasonDialog
        open={failing !== null}
        onOpenChange={(open) => !open && setFailing(null)}
        title={m["acceptance.feature.failTitle"]({ scenario: failing?.id ?? "" })}
        label={m["acceptance.feature.failField"]()}
        maxLength={NOTE_MAX}
        confirmLabel={m["acceptance.feature.failConfirm"]()}
        cancelLabel={m["acceptance.feature.cancel"]()}
        closeLabel={m["acceptance.feature.close"]()}
        onConfirm={async (note) => {
          if (failing) await send(failing, "failed", note);
          setFailing(null);
        }}
        failed={() => m["acceptance.feature.recordFailed"]()}
        container={layer}
      />
    </div>
  );
}
