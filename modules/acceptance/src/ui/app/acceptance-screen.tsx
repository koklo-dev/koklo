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
import { ProposalPage } from "./proposal.tsx";
import { ALERT, CENTER, LEAD, NOTICE_TITLE, PAGE } from "./styles.ts";

export type Messages = ReturnType<typeof bindMessages<typeof acceptanceMessages>>;

/** The Versions app, where a version is signed (KO-605), and the Tickets app, where it is built (KO-901). */
const VERSIONS_APP = "versions";
const TICKETS_APP = "tickets";

/** The window's pages: the campaign's overview (KO-1004) and the campaign Koklo proposes (KO-1002). */
export const CAMPAIGN_ROUTE = "/campaign";
export const PROPOSAL_ROUTE = "/proposal";

/** The page shown, or why there is none: no signed version, or a version not built yet. */
export type Page = "noVersion" | "notBuilt" | "proposal" | "campaign";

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
  if (asked === CAMPAIGN_ROUTE && data.campaign) return "campaign";
  return landing;
}

/**
 * The sidebar (boards FinRecette, FinRecettePret): `Campagne R-1` with `Vue d’ensemble` and one line per group with its
 * checks passed out of all, then `Pour finir`: `Retours` with those open, `Notes de version`, `Procès-verbal` with where
 * it stands. Before a campaign exists, only `Campagne proposée`. The groups, the returns, the notes and the report open
 * their pages with their tickets (KO-1004, KO-1007 to KO-1009): until then they are shown, not clickable.
 */
function AcceptanceSidebar({
  data,
  page,
  onNavigate,
  m,
}: {
  data: OverviewRead;
  page: Page;
  onNavigate(path: string): void;
  m: Messages;
}) {
  const campaign = data.campaign;
  if (!campaign) {
    return (
      <WindowSidebarSection
        label={m["acceptance.sidebar.proposal"]()}
        hideLabel
        entries={[
          {
            id: "proposal",
            label: m["acceptance.sidebar.proposal"](),
            icon: "auto_awesome",
            current: page === "proposal",
            onSelect: () => onNavigate(PROPOSAL_ROUTE),
          },
        ]}
      />
    );
  }
  const later = () => undefined;
  return (
    <>
      <WindowSidebarSection
        label={m["acceptance.sidebar.campaign"]({ key: campaign.key })}
        entries={[
          {
            id: "overview",
            label: m["acceptance.sidebar.overview"](),
            icon: "dashboard",
            current: page === "campaign",
            onSelect: () => onNavigate(CAMPAIGN_ROUTE),
            children: data.groups.map((group) => ({
              id: `group-${group.id}`,
              label: group.title,
              count: m["acceptance.sidebar.groupCount"]({
                passed: group.passed,
                total: group.total,
              }),
              disabled: true,
              onSelect: later,
            })),
          },
        ]}
      />
      <WindowSidebarSection
        label={m["acceptance.sidebar.finish"]()}
        entries={[
          {
            id: "returns",
            label: m["acceptance.sidebar.returns"](),
            icon: "feedback",
            count: m["acceptance.sidebar.openReturns"]({ count: data.returns.open }),
            disabled: true,
            onSelect: later,
          },
          {
            id: "notes",
            label: m["acceptance.sidebar.notes"](),
            icon: "description",
            disabled: true,
            onSelect: later,
          },
          {
            id: "report",
            label: m["acceptance.sidebar.report"](),
            icon: "signature",
            count: m["acceptance.sidebar.reportState"]({ state: data.report }),
            disabled: true,
            onSelect: later,
          },
        ]}
      />
    </>
  );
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
  const data = state.kind === "read" ? state.data : undefined;
  const page = data ? pageOf(path, data) : undefined;
  const trail = (
    <WindowBreadcrumb
      label={m["acceptance.trail.label"]()}
      items={
        data?.campaign && page === "campaign"
          ? [
              {
                id: "campaign",
                label: m["acceptance.sidebar.campaign"]({ key: data.campaign.key }),
              },
            ]
          : page === "proposal"
            ? [{ id: "proposal", label: m["acceptance.trail.proposal"]() }]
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
  return (
    <>
      {trail}
      <AcceptanceSidebar data={state.data} page={page} onNavigate={navigate} m={m} />
      <div style={PAGE}>
        {page === "campaign" && state.data.campaign ? (
          <CampaignPage
            version={version.number}
            campaign={state.data.campaign}
            canManage={state.data.canManage}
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
