import { bindMessages } from "@koklo/kit";
import { type AppWindowProps, useModuleHost, WindowSidebarSection } from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isIn } from "../../domain/spec.ts";
import { functionalMessages } from "../../messages.ts";
import { functionalApi, type GroupLine, type Spec } from "./api.ts";
import { EmptySpec } from "./empty.tsx";
import { FeatureView } from "./feature.tsx";
import { GroupView } from "./group.tsx";
import { GroupsHome } from "./groups.tsx";
import { CreateDialog } from "./parts.tsx";
import { PAGE } from "./styles.ts";

/**
 * The whole spec, read once and again each time another page is shown or something was saved; what is shown stays
 * while it is read again.
 */
function useSpec(path: string) {
  const host = useModuleHost();
  const api = useMemo(() => functionalApi(host), [host]);
  const [spec, setSpec] = useState<Spec>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const read = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    setFailed(false);
    api.list().then(
      (value) => mine === latest.current && setSpec(value),
      () => mine === latest.current && setFailed(true),
    );
  }, [api]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page reads the spec again
  useEffect(() => read(), [read, path]);
  return { api, spec, failed, read };
}

/**
 * The window of the Functional spec: the groups in its sidebar; on the right the table of the groups, one group's
 * features, or one feature's sheet.
 */
export default function FunctionalScreen({ path, params, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(functionalMessages, locale), [locale]);
  const { api, spec, failed, read } = useSpec(path);
  const [chosen, setChosen] = useState<string>();
  const [creating, setCreating] = useState(false);
  const current = spec?.versions.find((item) => item.current && !item.signed);
  const version = chosen ?? current?.number ?? "all";
  const features = useMemo(
    () =>
      (spec?.features ?? []).filter(
        (feature) => version === "all" || isIn(feature.plannedFor, version),
      ),
    [spec, version],
  );
  const groups: GroupLine[] = useMemo(
    () =>
      (spec?.groups ?? []).map((group) => {
        const own = features.filter((feature) => feature.group === group.id);
        return {
          ...group,
          featureCount: own.length,
          criteriaCount: own.reduce((sum, feature) => sum + feature.criteriaCount, 0),
        };
      }),
    [spec, features],
  );
  const inGroup = useMemo(
    () => features.filter((feature) => feature.group === params.group),
    [features, params.group],
  );

  if (!spec) {
    return (
      <div style={PAGE}>
        {failed ? (
          <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span>{m["functional.page.loadFailed"]()}</span>
            <Button size="sm" onClick={read}>
              {m["functional.page.retry"]()}
            </Button>
          </div>
        ) : (
          <SkeletonList label={m["functional.page.loading"]()} />
        )}
      </div>
    );
  }
  const openGroup = (id: string) => navigate(`/group/${encodeURIComponent(id)}`);
  const openFeature = (id: string) => navigate(`/feature/${encodeURIComponent(id)}`);
  const shownGroup =
    params.group ?? spec.features.find((feature) => feature.id === params.feature)?.group;
  const group = groups.find((item) => item.id === params.group);
  return (
    <>
      <WindowSidebarSection
        label={m["functional.sidebar.groups"]()}
        entries={groups.map((item) => ({
          id: item.id,
          label: item.title,
          count: item.featureCount,
          current: item.id === shownGroup,
          onSelect: () => openGroup(item.id),
        }))}
      />
      {params.feature ? (
        <FeatureView
          key={params.feature}
          id={params.feature}
          groups={spec.groups}
          api={api}
          onSaved={read}
          onBack={openGroup}
          m={m}
        />
      ) : group ? (
        <GroupView
          key={group.id}
          group={group}
          features={inGroup}
          versions={spec.versions}
          version={version}
          onVersion={setChosen}
          canWrite={spec.canWrite}
          api={api}
          onSaved={read}
          onBack={() => navigate("/")}
          onOpen={openFeature}
          m={m}
        />
      ) : groups.length === 0 ? (
        <div style={{ ...PAGE, blockSize: "100%" }}>
          <EmptySpec canWrite={spec.canWrite} onWrite={() => setCreating(true)} m={m} />
        </div>
      ) : (
        <GroupsHome
          groups={groups}
          versions={spec.versions}
          version={version}
          onVersion={setChosen}
          canWrite={spec.canWrite}
          onAdd={() => setCreating(true)}
          onOpen={openGroup}
          m={m}
        />
      )}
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
