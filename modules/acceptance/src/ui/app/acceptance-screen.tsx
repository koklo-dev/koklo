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
import { landingOf } from "../../domain/campaign.ts";
import { acceptanceMessages } from "../../messages.ts";
import type { OverviewRead } from "../../operations/overview.ts";
import { CampaignPage } from "./campaign.tsx";
import { FeaturePage } from "./feature.tsx";
import { GroupPage } from "./group.tsx";
import { NotesPage } from "./notes.tsx";
import { ProposalPage } from "./proposal.tsx";
import { ReportPage } from "./report.tsx";
import { ReturnView } from "./return.tsx";
import { ReturnsPage } from "./returns.tsx";
import {
  CAMPAIGN_ROUTE,
  featureRoute,
  groupRoute,
  NOTES_ROUTE,
  type Page,
  PROPOSAL_ROUTE,
  REPORT_ROUTE,
  RETURNS_ROUTE,
  returnRoute,
  trialFromReturnsRoute,
  trialRoute,
} from "./routes.ts";
import { AcceptanceSidebar } from "./sidebar.tsx";
import { ALERT, CENTER, LEAD, NOTICE_TITLE, PAGE } from "./styles.ts";
import { TrialView } from "./trial.tsx";

export type Messages = ReturnType<typeof bindMessages<typeof acceptanceMessages>>;

/** The Versions app, where a version is signed (KO-605), and the Tickets app, where it is built (KO-901). */
const VERSIONS_APP = "versions";
const TICKETS_APP = "tickets";

export {
  CAMPAIGN_ROUTE,
  featureRoute,
  groupRoute,
  NOTES_ROUTE,
  type Page,
  PROPOSAL_ROUTE,
  REPORT_ROUTE,
  RETURNS_ROUTE,
  trialRoute,
} from "./routes.ts";

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "read"; readonly data: OverviewRead };

/**
 * `acceptance.overview` for the version the desktop follows: one query key shared by the sidebar, the pages and the
 * desktop's card (KO-1280), read again when something of the acceptance changed; what was read stays when a later read
 * fails.
 */
function useOverview() {
  const host = useModuleHost();
  const { projectId, onChanged, errorOf, version } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<OverviewRead>("acceptance.overview", {
      projectId,
      ...(version ? { versionId: version } : {}),
    }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      (error: unknown) => {
        if (mine !== latest.current) return;
        const forbidden = errorOf(error)?.key === "kit.error.forbidden";
        setState((before) =>
          before.kind === "read" ? before : { kind: forbidden ? "forbidden" : "failed" },
        );
      },
    );
  }, [read, errorOf, projectId, version]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}

/**
 * The page shown: the one asked when it exists (the proposal only before a campaign, the campaign once one is open),
 * else where the window lands.
 */
export function pageOf(path: string, data: OverviewRead): Page {
  const asked = path.split("?")[0] ?? "";
  const landing = landingOf(data);
  if (landing === "noVersion" || landing === "notBuilt") return landing;
  if (asked === PROPOSAL_ROUTE && !data.campaign) return "proposal";
  if (data.campaign) {
    const group = /^\/group\/([^/]+)$/.exec(asked)?.[1];
    if (group) return { group: decodeURIComponent(group) };
    const feature = /^\/feature\/(F-\d{1,6})$/i.exec(asked)?.[1];
    if (feature) return { feature: feature.toUpperCase() };
    const trial = /^\/trial\/(E-\d{1,3})$/i.exec(asked)?.[1];
    if (trial) {
      const fromReturns = /[?&]from=returns(?:&|$)/.test(path);
      return fromReturns
        ? { trial: trial.toUpperCase(), fromReturns }
        : { trial: trial.toUpperCase() };
    }
    if (asked === RETURNS_ROUTE) return "returns";
    if (asked === NOTES_ROUTE) return "notes";
    if (asked === REPORT_ROUTE) return "report";
    const found = /^\/return\/([0-9a-f-]{36})$/i.exec(asked)?.[1];
    if (found) return { return: found.toLowerCase() };
    if (asked === CAMPAIGN_ROUTE) return "campaign";
  }
  return landing;
}

/** A page with nothing to show yet, or that could not be read: what it waits for and the action that moves it on. */
function Notice({
  title,
  lead,
  action,
}: {
  title: string;
  lead?: string;
  action?: { label: string; onSelect(): void } | undefined;
}) {
  return (
    <div style={CENTER}>
      <h1 style={NOTICE_TITLE}>{title}</h1>
      {lead ? <p style={{ ...LEAD, maxInlineSize: 420 }}>{lead}</p> : null}
      {action ? (
        <Button variant="primary" onClick={action.onSelect}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}

/** The overview being read, refused, or failed with "Réessayer". */
function Waiting({
  state,
  onRetry,
  m,
}: {
  state: "loading" | "failed" | "forbidden";
  onRetry(): void;
  m: Messages;
}) {
  if (state === "loading") return <SkeletonList label={m["acceptance.load.loading"]()} />;
  if (state === "forbidden") return <Notice title={m["acceptance.load.forbidden"]()} />;
  return (
    <div role="alert" style={ALERT}>
      <span>{m["acceptance.load.failed"]()}</span>
      <Button onClick={onRetry}>{m["acceptance.load.retry"]()}</Button>
    </div>
  );
}

/**
 * The Acceptance window (KO-1001, boards FinRecette and FinRecettePret): the version the desktop follows, its campaign
 * once one is open (KO-1004), else the campaign Koklo proposes (KO-1002). While the version is not built it says so and
 * opens the Tickets; before the client signed any version it opens Versions.
 */
export default function AcceptanceScreen({ path, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(acceptanceMessages, locale), [locale]);
  const { openApp, hasApp } = useShell();
  const { state, reload } = useOverview();
  // The group of the feature shown, once its page read it: its line stays current in the sidebar.
  const [featureGroup, setFeatureGroup] = useState<string | null>(null);
  const data = state.kind === "read" ? state.data : undefined;
  const page = data ? pageOf(path, data) : undefined;
  const campaignLabel = data?.campaign
    ? m["acceptance.sidebar.campaign"]({ key: data.campaign.key })
    : "";
  const groupShown = page && typeof page === "object" && "group" in page ? page.group : null;
  const groupTitle = data?.groups.find((group) => group.id === groupShown)?.title ?? groupShown;
  const toCampaign = () => navigate(CAMPAIGN_ROUTE);
  const trail = (
    <WindowBreadcrumb
      label={m["acceptance.trail.label"]()}
      items={
        data?.campaign && page === "campaign"
          ? [{ id: "campaign", label: campaignLabel }]
          : data?.campaign && groupShown
            ? [
                { id: "campaign", label: campaignLabel, onSelect: toCampaign },
                { id: "group", label: groupTitle ?? "" },
              ]
            : page === "proposal"
              ? [{ id: "proposal", label: m["acceptance.trail.proposal"]() }]
              : page === "returns"
                ? [{ id: "returns", label: m["acceptance.trail.returns"]() }]
                : page === "notes"
                  ? [{ id: "notes", label: m["acceptance.sidebar.notes"]() }]
                  : page === "report"
                    ? [{ id: "report", label: m["acceptance.sidebar.report"]() }]
                    : []
      }
    />
  );
  if (state.kind !== "read" || !page) {
    return (
      <>
        {trail}
        <div style={PAGE}>
          <Waiting state={state.kind === "read" ? "loading" : state.kind} onRetry={reload} m={m} />
        </div>
      </>
    );
  }
  const version = state.data.version;
  if (page === "noVersion" || !version) {
    return (
      <>
        {trail}
        <Notice
          title={m["acceptance.noVersion.title"]()}
          lead={m["acceptance.noVersion.lead"]()}
          action={
            hasApp(VERSIONS_APP)
              ? { label: m["acceptance.noVersion.open"](), onSelect: () => openApp(VERSIONS_APP) }
              : undefined
          }
        />
      </>
    );
  }
  if (page === "notBuilt") {
    return (
      <>
        {trail}
        <Notice
          title={m["acceptance.notBuilt.title"]()}
          lead={m["acceptance.notBuilt.lead"]({
            version: version.number,
            done: state.data.tickets.done,
            total: state.data.tickets.total,
          })}
          action={
            hasApp(TICKETS_APP)
              ? { label: m["acceptance.notBuilt.open"](), onSelect: () => openApp(TICKETS_APP) }
              : undefined
          }
        />
      </>
    );
  }
  const feature = typeof page === "object" && "feature" in page ? page.feature : null;
  const trial = typeof page === "object" && "trial" in page ? page.trial : null;
  const fromReturns = typeof page === "object" && "trial" in page && page.fromReturns === true;
  const returnShown = typeof page === "object" && "return" in page ? page.return : null;
  const toReturns = () => navigate(RETURNS_ROUTE);
  return (
    <>
      {feature || trial || returnShown ? null : trail}
      <AcceptanceSidebar
        data={state.data}
        page={page}
        groupShown={groupShown ?? ((feature || trial) && !fromReturns ? featureGroup : null)}
        onNavigate={navigate}
        m={m}
      />
      <div style={PAGE}>
        {groupShown ? (
          <GroupPage
            key={groupShown}
            group={groupShown}
            onBack={toCampaign}
            onFeature={(id) => navigate(featureRoute(id))}
            onTrial={(key) => navigate(trialRoute(key))}
            m={m}
          />
        ) : trial ? (
          <TrialView
            key={trial}
            trial={trial}
            campaignLabel={campaignLabel}
            onCampaign={toCampaign}
            onGroup={(id) => navigate(groupRoute(id))}
            onReturns={fromReturns ? toReturns : null}
            onRead={setFeatureGroup}
            m={m}
          />
        ) : returnShown ? (
          <ReturnView key={returnShown} id={returnShown} onReturns={toReturns} m={m} />
        ) : page === "returns" ? (
          <ReturnsPage
            version={version.number}
            groups={state.data.groups}
            onTrial={(key) => navigate(trialFromReturnsRoute(key))}
            onReturn={(id) => navigate(returnRoute(id))}
            m={m}
          />
        ) : page === "notes" ? (
          <NotesPage version={version.number} m={m} />
        ) : page === "report" ? (
          <ReportPage client={state.data.client} onReturns={toReturns} m={m} />
        ) : feature ? (
          <FeaturePage
            key={feature}
            feature={feature}
            campaignLabel={campaignLabel}
            onCampaign={toCampaign}
            onGroup={(id) => navigate(groupRoute(id))}
            onRead={setFeatureGroup}
            m={m}
          />
        ) : page === "campaign" && state.data.campaign ? (
          <CampaignPage
            version={version.number}
            data={state.data}
            onGroup={(id) => navigate(groupRoute(id))}
            onReturns={toReturns}
            onReport={() => navigate(REPORT_ROUTE)}
            m={m}
          />
        ) : (
          <ProposalPage
            version={version.number}
            canManage={state.data.canManage}
            onOpened={() => navigate(CAMPAIGN_ROUTE)}
            m={m}
          />
        )}
      </div>
    </>
  );
}
