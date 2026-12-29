import {
  type AppWindowProps,
  useKokloPage,
  useModuleHost,
  useShell,
  WindowBreadcrumb,
  type WindowCrumb,
} from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { useEffect, useMemo, useRef } from "react";
import { CLIENT_HOME, clientFeatureRoute, clientGroupRoute, clientPlaceOf } from "./address.ts";
import { FeaturePage } from "./feature-page.tsx";
import { GroupPage } from "./group-page.tsx";
import { ListPage } from "./list-page.tsx";
import { MUTED, messagesFor, PAGE } from "./parts.tsx";
import { useClientSpec } from "./use-client-spec.ts";

/**
 * "Votre projet › Ce que fera votre site" (KO-507, boards FinMarieValider, FinMarieValiderGroupe, FinMarieGroupeListe,
 * FinMarieFonctionnalite, FinMarieValiderSombre): what the site will do, as the client reads it once a version is
 * handed to her. One screen for the three pages (the list of groups, a group, a feature), so what was read stays from
 * one page to the next. `functional.clientSpec` gives her only the groups planned for her version, without the agency's
 * numbers or fields; a Viewer reads and sees no button to validate.
 */
export default function ClientSpecScreen({ path, params, navigate }: AppWindowProps) {
  const format = useFormat();
  const m = useMemo(() => messagesFor(format.locale), [format.locale]);
  const host = useModuleHost();
  const { openPanel } = useShell();
  const { load, reload } = useClientSpec();
  const place = clientPlaceOf(path, params);
  // Coming back to the window reads it again, quietly: the team may have answered meanwhile.
  const first = useRef(true);
  useEffect(() => {
    if (first.current && load.phase === "ready") void reload(true);
    first.current = false;
  }, [load.phase, reload]);
  const spec = load.phase === "ready" ? load.spec : undefined;
  const group = place.group ? spec?.groups.find((item) => item.id === place.group) : undefined;
  const feature = group && place.feature !== undefined ? group.features[place.feature] : undefined;
  useKokloPage(
    spec
      ? {
          title: feature?.title ?? group?.title ?? m["functional.client.group"](),
          subject: {
            deliverable: "functional",
            ...(group ? { group: group.id } : {}),
            ...(group && feature && place.feature !== undefined
              ? { feature: String(place.feature + 1) }
              : {}),
          },
        }
      : undefined,
  );
  const trail: WindowCrumb[] = [
    { id: "project", label: m["functional.client.project"](), onSelect: () => navigate("/") },
    {
      id: "spec",
      label: m["functional.client.group"](),
      onSelect: () => navigate(CLIENT_HOME),
    },
    ...(group
      ? [{ id: "group", label: group.title, onSelect: () => navigate(clientGroupRoute(group.id)) }]
      : []),
    ...(feature ? [{ id: "feature", label: feature.title }] : []),
  ];
  const breadcrumb = <WindowBreadcrumb label={m["functional.client.trail"]()} items={trail} />;
  const ask = () => openPanel("koklo");
  if (load.phase === "loading") {
    return (
      <>
        {breadcrumb}
        <div style={PAGE}>
          <SkeletonList label={m["functional.client.loading"]()} />
        </div>
      </>
    );
  }
  if (load.phase === "failed" || !spec) {
    return (
      <>
        {breadcrumb}
        <div style={PAGE}>
          <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span>{m["functional.client.loadFailed"]()}</span>
            <Button size="sm" onClick={() => void reload()}>
              {m["functional.page.retry"]()}
            </Button>
          </div>
        </div>
      </>
    );
  }
  if (spec.version === null) {
    return (
      <>
        {breadcrumb}
        <div style={PAGE}>
          <p style={MUTED}>{m["functional.client.empty"]()}</p>
        </div>
      </>
    );
  }
  if (place.group && !group) {
    return (
      <>
        {breadcrumb}
        <div style={PAGE}>
          <p role="status" style={MUTED}>
            {m["functional.client.gone"]()}
          </p>
          <div>
            <Button size="sm" onClick={() => navigate(CLIENT_HOME)}>
              {m["functional.client.backTo"]({ page: m["functional.client.group"]() })}
            </Button>
          </div>
        </div>
      </>
    );
  }
  if (group && feature && place.feature !== undefined) {
    const at = place.feature;
    return (
      <>
        {breadcrumb}
        <FeaturePage
          key={`${group.id}/${at}`}
          group={group}
          index={at}
          canRequest={spec.canValidate}
          onBack={() => navigate(clientGroupRoute(group.id))}
          onOpen={(index) => navigate(clientFeatureRoute(group.id, index))}
          onAsk={ask}
          m={m}
        />
      </>
    );
  }
  if (group) {
    return (
      <>
        {breadcrumb}
        <GroupPage
          key={group.id}
          group={group}
          canValidate={spec.canValidate}
          onBack={() => navigate(CLIENT_HOME)}
          onOpen={(index) => navigate(clientFeatureRoute(group.id, index))}
          onValidate={() =>
            host.call("functional.validateGroup", { projectId: host.projectId, group: group.id })
          }
          onValidated={() => reload(true)}
          errorText={(error) => host.proposalErrorText(error)}
          onAsk={ask}
          m={m}
        />
      </>
    );
  }
  return (
    <>
      {breadcrumb}
      <ListPage
        spec={spec}
        page={place.page}
        query={place.query}
        onPlace={(next) => navigate(next, { replace: true })}
        onOpen={(id) => navigate(clientGroupRoute(id))}
        onAsk={ask}
        m={m}
      />
    </>
  );
}
