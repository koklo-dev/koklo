import { bindMessages } from "@koklo/kit";
import {
  type AppWindowProps,
  useModuleHost,
  useShell,
  useWindowSubtitle,
  WindowBreadcrumb,
  type WindowCrumb,
  WindowSidebarSection,
} from "@koklo/shell";
import { Button, DEFAULT_PER_PAGE, SkeletonList, useFormat } from "@koklo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { functionalMessages } from "../../messages.ts";
import {
  featureRoute,
  groupRoute,
  REVIEW_APP,
  REVIEW_FUNCTIONAL,
  readAddress,
  reviewProposalRoute,
  withAddress,
} from "./address.ts";
import {
  functionalApi,
  isLockedVersion,
  type ListRequest,
  type Spec,
  type SpecVersion,
} from "./api.ts";
import { EmptySpec } from "./empty.tsx";
import { FeatureView } from "./feature.tsx";
import { GroupView } from "./group.tsx";
import { GroupsHome } from "./groups.tsx";
import { CreateDialog, FeatureSearch } from "./parts.tsx";
import {
  ProposeDialog,
  RunNotice,
  useKokloReply,
  useRunUpdates,
  WritingView,
} from "./proposal.tsx";
import { SearchResults } from "./search.tsx";
import { useSearchField } from "./search-field.ts";
import {
  DismissButton,
  DismissedView,
  FrozenBanner,
  ReadyBanner,
  useFraming,
  useSettle,
} from "./settled.tsx";
import { PAGE } from "./styles.ts";

/**
 * The groups and the page of features shown, read again each time another one is shown or something was saved. What
 * was read stays on screen meanwhile, with what it was read for.
 */
function useSpec(path: string, request: ListRequest) {
  const host = useModuleHost();
  const api = useMemo(() => functionalApi(host), [host]);
  const [read, setRead] = useState<{ spec: Spec; request: ListRequest }>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const now = useRef(request);
  now.current = request;
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    const asked = now.current;
    setFailed(false);
    api.list(asked).then(
      (spec) => mine === latest.current && setRead({ spec, request: asked }),
      () => mine === latest.current && setFailed(true),
    );
  }, [api]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page, group or filter reads again
  useEffect(() => reload(), [reload, path]);
  // Someone froze or set aside a deliverable, here or elsewhere.
  useEffect(() => host.onChanged?.(reload), [host.onChanged, reload]);
  return { api, spec: read?.spec, readFor: read?.request, failed, reload };
}

/**
 * The window of the Functional spec: the groups in its sidebar, the trail in its title bar; on the right the table of
 * the groups, one group's features, or one feature's sheet.
 */
export default function FunctionalScreen({ path, params, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(functionalMessages, locale), [locale]);
  const { openApp, hasApp } = useShell();
  // Koklo's proposals are reviewed in the Review app, where the instance has it (KO-504); else on the feature's sheet.
  const review = hasApp(REVIEW_APP)
    ? (path: string = REVIEW_FUNCTIONAL) => openApp(REVIEW_APP, path)
    : undefined;
  const address = readAddress(path);
  const { api, spec, readFor, failed, reload } = useSpec(path, {
    version: address.version ?? "current",
    ...(params.group
      ? { group: params.group, page: address.page, pageSize: DEFAULT_PER_PAGE }
      : { pageSize: 0 }),
  });
  const [creating, setCreating] = useState(false);
  const [proposing, setProposing] = useState(false);
  const [runFailed, setRunFailed] = useState(false);
  const host = useModuleHost();
  const { openPanel } = useShell();
  const showKoklo = useCallback(
    (conversationId: string) => {
      host.showConversation?.(conversationId);
      openPanel("koklo");
    },
    [host, openPanel],
  );
  const run = spec?.proposal;
  const writing = useRunUpdates(run, reload);
  useKokloReply(run, showKoklo);
  const field = useSearchField(path, navigate);
  const framing = useFraming(api, spec);
  const { refused, settle, done, say } = useSettle(reload, m);
  const current = spec?.versions.find((item) => item.current);
  const dismissed = current?.dismissed === true;
  useWindowSubtitle(
    dismissed ? m["functional.dismiss.heading"]({ version: current.number }) : undefined,
  );
  const searching = address.query !== "";
  // The group of the feature last loaded, with its number: never shown for another feature.
  const [loaded, setLoaded] = useState<{ feature: string; group: string }>();

  if (!spec) {
    return (
      <div style={PAGE}>
        {failed ? (
          <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span>{m["functional.page.loadFailed"]()}</span>
            <Button size="sm" onClick={reload}>
              {m["functional.page.retry"]()}
            </Button>
          </div>
        ) : (
          <SkeletonList label={m["functional.page.loading"]()} />
        )}
      </div>
    );
  }
  const version = address.version ?? spec.version ?? "all";
  // The filter goes along from page to page; another list starts on its first page.
  const go = (route: string, page = 1) => {
    field.leave();
    navigate(withAddress(route, { version: address.version, page }));
  };
  // From a feature, the group is shown at the page that was left.
  const back = (group: string) => go(groupRoute(group), address.page);
  const onVersion = (next: string) =>
    navigate(
      withAddress(params.group ? groupRoute(params.group) : "/", { version: next, page: 1 }),
    );
  const openGroup = (id: string) => go(groupRoute(id));
  /** Stops, retries or gives up a run, then reads again; a failure is said and nothing changes. */
  const act = (call: Promise<unknown>) => {
    setRunFailed(false);
    call.then(reload, () => setRunFailed(true));
  };
  const notice = (
    <>
      <RunNotice
        run={spec.proposal}
        canWrite={spec.canWrite}
        onAnswer={showKoklo}
        onRetry={(runId) => act(api.propose({ mode: "resume", runId }))}
        onGiveUp={(runId) => act(api.stopProposal(runId))}
        m={m}
      />
      {runFailed ? <p role="alert">{m["functional.run.stopFailed"]()}</p> : null}
    </>
  );
  const shownGroup = searching
    ? undefined
    : (params.group ?? (loaded && loaded.feature === params.feature ? loaded.group : undefined));
  const group = spec.groups.find((item) => item.id === params.group);
  const trailGroup = spec.groups.find((item) => item.id === shownGroup);
  const trail: WindowCrumb[] = [
    { id: "framing", label: m["functional.trail.framing"](), onSelect: () => openApp("framing") },
    { id: "functional", label: m["functional.app.title"](), onSelect: () => go("/") },
    ...(trailGroup
      ? [
          {
            id: "group",
            label: trailGroup.title,
            onSelect: () => (params.feature ? back(trailGroup.id) : openGroup(trailGroup.id)),
          },
        ]
      : []),
    ...(params.feature && !searching ? [{ id: "feature", label: params.feature }] : []),
    ...(searching ? [{ id: "search", label: m["functional.search.heading"]() }] : []),
  ];
  const search = <FeatureSearch {...field.props} m={m} />;
  const takesFeatures = (item: SpecVersion) => !isLockedVersion(item) && !item.dismissed;
  const openVersions = spec.versions.filter(takesFeatures);
  const viewed = spec.versions.find((item) => item.number === version);
  // Nothing is written where the list shown is frozen or signed.
  const canWrite = spec.canWrite && (viewed ? takesFeatures(viewed) : openVersions.length > 0);
  // A new feature takes the current version, unless it takes none: then the one shown, or the next open one.
  const newPlannedFor =
    current && !takesFeatures(current)
      ? viewed && takesFeatures(viewed)
        ? viewed.number
        : openVersions[0]?.number
      : undefined;
  const manages = framing?.canManage === true && current !== undefined && !current.signed;
  // What the banner and the freeze speak of: the current version, when the list shows it.
  const onCurrent = current !== undefined && version === current.number;
  const freezable =
    manages && onCurrent && !current.frozen && !writing && spec.groups.some((g) => g.featureCount);
  const freeze = () => settle(api.freeze());
  const banner = (
    <>
      {current?.frozen && framing && (onCurrent || version === "all") ? (
        <FrozenBanner
          version={current.number}
          framing={framing}
          onReopen={manages ? () => settle(api.reopen()) : undefined}
          m={m}
        />
      ) : null}
      {freezable && spec.toReview === 0 ? (
        <ReadyBanner
          version={current.number}
          client={framing?.client ?? null}
          onFreeze={freeze}
          m={m}
        />
      ) : null}
      {refused ? <p role="alert">{refused}</p> : null}
    </>
  );
  return (
    <>
      <WindowBreadcrumb label={m["functional.trail.label"]()} items={trail} />
      {dismissed ? null : (
        <WindowSidebarSection
          label={m["functional.sidebar.groups"]()}
          entries={spec.groups.map((item) => ({
            id: item.id,
            label: item.title,
            count: item.featureCount,
            current: item.id === shownGroup,
            onSelect: () => openGroup(item.id),
          }))}
        />
      )}
      {failed ? (
        <div role="alert" style={{ display: "flex", gap: 12, padding: "12px 40px 0" }}>
          <span>{m["functional.page.loadFailed"]()}</span>
          <Button size="sm" onClick={reload}>
            {m["functional.page.retry"]()}
          </Button>
        </div>
      ) : null}
      {dismissed ? (
        <DismissedView
          version={current.number}
          framing={framing}
          onRestore={manages ? () => settle(api.restore()) : undefined}
          refused={refused}
          m={m}
        />
      ) : searching ? (
        <SearchResults
          api={api}
          query={address.query}
          page={address.found}
          onPage={(found) =>
            navigate(withAddress(path.split("?")[0] ?? "/", { ...address, found }))
          }
          onOpen={(id) => go(featureRoute(id))}
          onClear={() => field.props.onChange("")}
          onAsk={() => openPanel("koklo")}
          search={search}
          m={m}
        />
      ) : params.feature ? (
        <FeatureView
          key={`${params.feature}@${address.at ?? ""}`}
          id={params.feature}
          at={address.at}
          onOpenAt={(at) =>
            navigate(
              withAddress(featureRoute(params.feature as string), {
                version: address.version,
                page: address.page,
                at: at ?? undefined,
              }),
            )
          }
          groups={spec.groups}
          api={api}
          onSaved={reload}
          onReview={review ? (id) => review(reviewProposalRoute(id)) : undefined}
          onBack={back}
          onGroup={setLoaded}
          m={m}
        />
      ) : group ? (
        <GroupView
          key={group.id}
          group={group}
          features={spec.features}
          total={spec.total}
          page={readFor?.page === address.page ? spec.page : address.page}
          onPage={(page) => go(groupRoute(group.id), page)}
          loading={readFor?.group !== group.id}
          versions={spec.versions}
          version={version}
          onVersion={onVersion}
          canWrite={canWrite}
          plannedFor={newPlannedFor}
          api={api}
          onSaved={reload}
          onBack={() => go("/")}
          onOpen={(id) => go(featureRoute(id), address.page)}
          search={search}
          m={m}
        />
      ) : writing && run ? (
        <WritingView run={run} onStop={() => act(api.stopProposal(run.id))} m={m} />
      ) : spec.groups.length === 0 ? (
        <div style={{ ...PAGE, blockSize: "100%" }}>
          {notice}
          <EmptySpec
            skip={
              manages ? (
                <DismissButton
                  version={current.number}
                  dismiss={async (reason) => {
                    await api.dismiss(reason);
                    done();
                  }}
                  failed={say}
                  m={m}
                />
              ) : null
            }
            canWrite={spec.canWrite}
            onWrite={() => setCreating(true)}
            onPropose={() => setProposing(true)}
            m={m}
          />
        </div>
      ) : (
        <GroupsHome
          groups={spec.groups}
          toReview={spec.toReview}
          notice={notice}
          versions={spec.versions}
          version={version}
          onVersion={onVersion}
          page={address.page}
          onPage={(page) => go("/", page)}
          canWrite={canWrite}
          banner={banner}
          onFreeze={freezable && spec.toReview > 0 ? freeze : undefined}
          onOpenReview={
            // The Review lists the current version's proposals: elsewhere the button would open an empty list.
            review && (address.version === undefined || address.version === current?.number)
              ? () => review()
              : undefined
          }
          onAdd={() => setCreating(true)}
          onOpen={openGroup}
          search={search}
          m={m}
        />
      )}
      <ProposeDialog
        open={proposing}
        onOpenChange={setProposing}
        propose={api.propose}
        onStarted={reload}
        m={m}
      />
      <CreateDialog
        open={creating}
        onOpenChange={setCreating}
        title={m["functional.form.newGroup"]()}
        lineLabel={m["functional.form.description"]()}
        create={async (title, description) => {
          const { group: made } = await api.createGroup({ title, description });
          openGroup(made.id);
        }}
        m={m}
      />
    </>
  );
}
