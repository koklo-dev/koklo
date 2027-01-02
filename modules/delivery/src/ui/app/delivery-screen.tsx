import { bindMessages } from "@koklo/kit";
import { type AppWindowProps, WindowBreadcrumb, WindowSidebarSection } from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { useMemo } from "react";
import { deliveryMessages } from "../../messages.ts";
import type { OverviewRead } from "../../operations/overview.ts";
import { GoLivePage } from "./go-live.tsx";
import { HistoryPage } from "./history.tsx";
import { OverviewPage } from "./overview.tsx";
import { useDeliveryRead } from "./read.ts";
import { ALERT, CENTER, NOTICE_TITLE, PAGE } from "./styles.ts";
import { WiringPage } from "./wiring.tsx";
import {
  goLiveRoute,
  HISTORY_ROUTE,
  type Messages,
  OVERVIEW_ROUTE,
  type Page,
  pageOf,
  WIRING_ROUTE,
} from "./words.ts";

/** The sidebar's icon for where a version is on its way to production. */
const STATE_ICON: Readonly<Record<OverviewRead["versions"][number]["state"], string>> = {
  waiting: "hourglass_empty",
  ready: "merge",
  running: "progress_activity",
  failed: "error",
  live: "cloud_done",
};

/**
 * The sidebar (boards FinLivraison*): `Livraison` with `Vue d’ensemble`, `Historique` and `Raccordement`, then `Vers la
 * production` with each signed version and where it is (en attente, à fusionner, en cours, échec, en ligne).
 */
function DeliverySidebar({
  data,
  page,
  onNavigate,
  m,
}: {
  data: OverviewRead | undefined;
  page: Page;
  onNavigate(path: string): void;
  m: Messages;
}) {
  const shown = typeof page === "object" ? page.goLive : null;
  return (
    <>
      <WindowSidebarSection
        label={m["delivery.app.title"]()}
        entries={[
          {
            id: "overview",
            label: m["delivery.sidebar.overview"](),
            icon: "dashboard",
            current: page === "overview",
            onSelect: () => onNavigate(OVERVIEW_ROUTE),
          },
          {
            id: "history",
            label: m["delivery.sidebar.history"](),
            icon: "history",
            current: page === "history",
            onSelect: () => onNavigate(HISTORY_ROUTE),
          },
          {
            id: "wiring",
            label: m["delivery.sidebar.wiring"](),
            icon: "cable",
            current: page === "wiring",
            onSelect: () => onNavigate(WIRING_ROUTE),
          },
        ]}
      />
      {data && data.versions.length > 0 ? (
        <WindowSidebarSection
          label={m["delivery.sidebar.toProduction"]()}
          entries={data.versions.map((version) => ({
            id: `version-${version.number}`,
            label: `v${version.number}`,
            icon: STATE_ICON[version.state],
            count: m["delivery.sidebar.state"]({ state: version.state }),
            current: shown === version.number,
            onSelect: () => onNavigate(goLiveRoute(version.number)),
          }))}
        />
      ) : null}
    </>
  );
}

/**
 * The Delivery window (KO-1101): the overview of the environments and the version followed, the history of the
 * deployments (KO-1103), what Koklo reads of GitHub (Raccordement), and a version's go-live in six steps (KO-1104).
 */
export default function DeliveryScreen({ path, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(deliveryMessages, locale), [locale]);
  const page = pageOf(path);
  const { state, reload } = useDeliveryRead<OverviewRead>("delivery.overview", {});
  const data = state.kind === "read" ? state.data : undefined;
  const trail = (
    <WindowBreadcrumb
      label={m["delivery.trail.label"]()}
      items={
        typeof page === "object"
          ? [
              {
                id: "production",
                label: m["delivery.sidebar.toProduction"](),
                onSelect: () => navigate(OVERVIEW_ROUTE),
              },
              { id: "version", label: `v${page.goLive}` },
            ]
          : page === "history"
            ? [{ id: "history", label: m["delivery.sidebar.history"]() }]
            : page === "wiring"
              ? [{ id: "wiring", label: m["delivery.sidebar.wiring"]() }]
              : []
      }
    />
  );
  return (
    <>
      {trail}
      <DeliverySidebar data={data} page={page} onNavigate={navigate} m={m} />
      <div style={PAGE}>
        {state.kind === "loading" ? (
          <SkeletonList label={m["delivery.load.loading"]()} />
        ) : state.kind === "failed" || !data ? (
          state.kind === "failed" && state.key === "kit.error.forbidden" ? (
            <div style={CENTER}>
              <p style={NOTICE_TITLE}>{m["delivery.load.forbidden"]()}</p>
            </div>
          ) : (
            <div role="alert" style={ALERT}>
              <span>{m["delivery.load.failed"]()}</span>
              <Button onClick={reload}>{m["delivery.load.retry"]()}</Button>
            </div>
          )
        ) : typeof page === "object" ? (
          <GoLivePage key={page.goLive} version={page.goLive} m={m} />
        ) : page === "history" ? (
          <HistoryPage m={m} />
        ) : page === "wiring" ? (
          <WiringPage data={data} m={m} />
        ) : (
          <OverviewPage data={data} onGoLive={(version) => navigate(goLiveRoute(version))} m={m} />
        )}
      </div>
    </>
  );
}
