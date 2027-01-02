import { bindMessages } from "@koklo/kit";
import {
  type AppWindowProps,
  readOf,
  useModuleHost,
  useShell,
  WindowBreadcrumb,
  WindowSidebarSection,
} from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { acceptanceMessages } from "../../messages.ts";
import type { TrialsRead } from "../../operations/client-trials.ts";
import { type Capture, ReturnDialog } from "./return-dialog.tsx";
import {
  DECLINED_ROUTE,
  DoneCard,
  REPORT_ROUTE,
  SignDialog,
  ThanksPage,
  useClientReport,
} from "./sign.tsx";
import { TrialPage } from "./trial-page.tsx";
import { GroupPage, OverviewPage } from "./trials-pages.tsx";
import { type Messages, MUTED, PAGE, type TrialsGroup } from "./trials-parts.tsx";

/** A group's page, and one of its trials by its place (from 1: her numbers, never the agency's). */
export const groupRoute = (group: string) => `/group/${encodeURIComponent(group)}`;
export const trialRoute = (group: string, index: number) => `${groupRoute(group)}/${index + 1}`;

export type Place =
  | { readonly kind: "overview" }
  | { readonly kind: "report"; readonly declined: boolean }
  | { readonly kind: "group"; readonly group: string }
  | { readonly kind: "trial"; readonly group: string; readonly index: number };

/** The page a path names: the overview, a group, or a trial of a group (its place, from 0). */
export function placeOf(path: string): Place {
  const parts = (path.split("?")[0] ?? "").split("/").filter(Boolean);
  if (parts[0] === "report") return { kind: "report", declined: parts[1] === "declined" };
  if (parts[0] !== "group" || !parts[1]) return { kind: "overview" };
  const group = decodeURIComponent(parts[1]);
  const index = Number(parts[2]);
  return parts[2] && Number.isInteger(index) && index >= 1
    ? { kind: "trial", group, index: index - 1 }
    : { kind: "group", group };
}

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly data: TrialsRead };

/** `acceptance.trials`, read again once per `acceptance.changed`; what was read stays when a later read fails. */
function useTrials() {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<TrialsRead>("acceptance.trials", { projectId }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      () =>
        mine === latest.current &&
        setState((before) => (before.kind === "read" ? before : { kind: "failed" })),
    );
  }, [read, projectId]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}

/** `Ce que fera votre site` in the sidebar: each group holding trials and those she played (`1 sur 2`). */
function GroupsSidebar({
  groups,
  current,
  onNavigate,
  m,
}: {
  groups: readonly TrialsGroup[];
  current: string | null;
  onNavigate(path: string): void;
  m: Messages;
}) {
  if (groups.length === 0) return null;
  return (
    <WindowSidebarSection
      label={m["acceptance.client.groups"]()}
      entries={groups.map((group) => ({
        id: group.id,
        label: group.title,
        count: m["acceptance.client.count"]({ played: group.played, total: group.total }),
        current: current === group.id,
        onSelect: () => onNavigate(groupRoute(group.id)),
      }))}
    />
  );
}

/**
 * Marie's `Vos essais` (KO-1005, boards FinMarieEssaisAccueil, FinMarieEssaisGroupe, FinMarieEssai): her trials on the
 * test version, in her words, group by group; a trial's steps and what should happen, her answer "Ça marche" or "Ça ne
 * marche pas" with her words and a capture (KO-1006), and the team's answer. Never a scenario, a ticket, a person of the
 * team nor a commit. Once every trial is played, the card to sign the acceptance report, her dialog and her thanks (KO-1010).
 */
export default function TrialsScreen({ path, navigate }: AppWindowProps) {
  const format = useFormat();
  const m = useMemo(() => bindMessages(acceptanceMessages, format.locale), [format.locale]);
  const host = useModuleHost();
  const { openPanel, showDesktop } = useShell();
  const { state, reload } = useTrials();
  const [signing, setSigning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const [returning, setReturning] = useState(false);
  const place = placeOf(path);
  const data = state.kind === "read" ? state.data : undefined;
  const allPlayed = data !== undefined && data.total > 0 && data.played === data.total;
  const { report, reload: reloadReport } = useClientReport(allPlayed || place.kind === "report");
  const group =
    place.kind === "overview" || place.kind === "report"
      ? undefined
      : data?.groups.find((item) => item.id === place.group);
  const trial = place.kind === "trial" ? group?.trials[place.index] : undefined;
  const title = m["acceptance.client.title"]();
  const trail = (
    <WindowBreadcrumb
      label={m["acceptance.client.trail"]()}
      items={[
        place.kind === "overview" || (place.kind !== "report" && !group)
          ? { id: "overview", label: title }
          : { id: "overview", label: title, onSelect: () => navigate("/") },
        ...(place.kind === "report"
          ? [{ id: "report", label: m["acceptance.thanks.trail"]() }]
          : []),
        ...(group
          ? [
              trial
                ? {
                    id: "group",
                    label: group.title,
                    onSelect: () => navigate(groupRoute(group.id)),
                  }
                : { id: "group", label: group.title },
            ]
          : []),
        ...(group && trial ? [{ id: "trial", label: trial.title }] : []),
      ]}
    />
  );
  const status = (
    <p role="status" className="ko-visually-hidden">
      {said}
    </p>
  );
  if (state.kind === "loading") {
    return (
      <>
        {trail}
        <div style={PAGE}>
          <SkeletonList label={m["acceptance.client.loading"]()} />
        </div>
      </>
    );
  }
  if (state.kind === "failed" || !data) {
    return (
      <>
        {trail}
        <div style={PAGE}>
          <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span>{m["acceptance.client.failed"]()}</span>
            <Button size="sm" onClick={reload}>
              {m["acceptance.client.retry"]()}
            </Button>
          </div>
        </div>
      </>
    );
  }
  const campaign = data.campaign;
  if (!campaign) {
    return (
      <>
        {trail}
        <div style={{ ...PAGE, alignItems: "center", justifyContent: "center", gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>
            {m["acceptance.client.notYet"]()}
          </h1>
          <p style={{ ...MUTED, maxInlineSize: 440, textAlign: "center" }}>
            {m["acceptance.client.notYetLead"]()}
          </p>
        </div>
      </>
    );
  }
  const works = async (key: string) => {
    setBusy(true);
    setSaid("");
    try {
      await host.call("acceptance.markWorks", { projectId: host.projectId, trial: key });
      setSaid(m["acceptance.client.worksSaved"]());
    } catch {
      setSaid(m["acceptance.client.worksFailed"]());
    } finally {
      setBusy(false);
    }
  };
  const sendReturn = async (key: string, words: string, capture: Capture | null) => {
    await host.call("acceptance.sendReturn", {
      projectId: host.projectId,
      trial: key,
      words,
      ...(capture ? { capture: { type: capture.type, data: capture.data } } : {}),
    });
    setReturning(false);
    setSaid(m["acceptance.client.returnSaved"]());
    reload();
  };
  /** Her refusal in her words: the capture's size or type, the campaign closed; else the generic line. */
  const refusal = (error: unknown): string | undefined => {
    const key = host.errorOf(error)?.key;
    if (key === "acceptance.error.captureTooLarge") {
      return m["acceptance.error.captureTooLarge"]({ limit: "2" });
    }
    if (key === "acceptance.error.captureNotImage") return m["acceptance.error.captureNotImage"]();
    if (key === "acceptance.error.trialsClosed") return m["acceptance.client.closed"]();
    return undefined;
  };
  const signNow = async (decision: "accepted" | "reserves" | "refused", words: string) => {
    await host.call("acceptance.sign", {
      projectId: host.projectId,
      fingerprint: report?.report?.fingerprint ?? "",
      decision,
      words,
    });
    setSigning(false);
    reload();
    reloadReport();
    navigate(decision === "refused" ? DECLINED_ROUTE : REPORT_ROUTE);
  };
  /** Her signature refused: the report withdrawn or changed meanwhile, or her words missing; else the generic line. */
  const signRefusal = (error: unknown): string | undefined => {
    const refused = host.errorOf(error);
    if (refused?.key === "acceptance.error.reportWithdrawn") {
      reloadReport();
      return m["acceptance.error.reportWithdrawn"]();
    }
    if (refused?.key === "acceptance.error.reportChanged") {
      reloadReport();
      return m["acceptance.error.reportChanged"]();
    }
    if (refused?.key === "acceptance.error.signWords") {
      return m["acceptance.error.signWords"]({
        decision: String(refused.params.decision ?? "refused"),
      });
    }
    return undefined;
  };
  const gone =
    place.kind !== "overview" &&
    place.kind !== "report" &&
    (!group || (place.kind === "trial" && !trial));
  const closed =
    campaign.state === "open" ? null : (
      <p style={{ ...MUTED, marginBlockStart: 16 }}>{m["acceptance.client.closed"]()}</p>
    );
  return (
    <>
      {trail}
      <GroupsSidebar groups={data.groups} current={group?.id ?? null} onNavigate={navigate} m={m} />
      {status}
      <div style={PAGE}>
        {gone ? (
          <p style={MUTED}>{m["acceptance.client.gone"]()}</p>
        ) : place.kind === "report" ? (
          <ThanksPage report={report} declined={place.declined} onDesktop={showDesktop} m={m} />
        ) : place.kind === "overview" || !group ? (
          <OverviewPage
            data={data}
            campaign={campaign}
            done={
              allPlayed ? (
                <DoneCard
                  report={report}
                  onSign={() => setSigning(true)}
                  onSeen={() => navigate(REPORT_ROUTE)}
                  m={m}
                />
              ) : null
            }
            endsOn={format.calendarDate(campaign.endsOn, { day: "numeric", month: "long" })}
            onGroup={(id) => navigate(groupRoute(id))}
            m={m}
          />
        ) : place.kind === "trial" && trial ? (
          <TrialPage
            key={trial.key}
            group={group}
            index={place.index}
            canTry={data.canTry}
            busy={busy}
            onBack={() => navigate(groupRoute(group.id))}
            onOpen={(index) => navigate(trialRoute(group.id, index))}
            onAsk={() => openPanel("koklo")}
            onWorks={() => void works(trial.key)}
            onNotWorks={() => setReturning(true)}
            before={closed}
            m={m}
          />
        ) : (
          <GroupPage
            key={group.id}
            group={group}
            onBack={() => navigate("/")}
            onTrial={(index) => navigate(trialRoute(group.id, index))}
            m={m}
          />
        )}
      </div>
      {returning && trial ? (
        <ReturnDialog
          title={trial.title}
          agency={data.agency}
          onClose={() => setReturning(false)}
          onSend={(words, capture) => sendReturn(trial.key, words, capture)}
          errorText={refusal}
          m={m}
        />
      ) : null}
      {signing && report?.report ? (
        <SignDialog
          report={report.report}
          onClose={() => setSigning(false)}
          onSign={signNow}
          errorText={signRefusal}
          m={m}
        />
      ) : null}
    </>
  );
}
