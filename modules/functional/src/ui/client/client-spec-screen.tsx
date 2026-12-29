import {
  type AppWindowProps,
  useKokloPage,
  useModuleHost,
  useShell,
  WindowBreadcrumb,
  type WindowCrumb,
} from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { CLIENT_HOME, clientFeatureRoute, clientGroupRoute, clientPlaceOf } from "./address.ts";
import { ChangeDialog } from "./change-parts.tsx";
import { ChangesPage } from "./changes-page.tsx";
import { FeaturePage } from "./feature-page.tsx";
import { GroupPage } from "./group-page.tsx";
import { ListPage } from "./list-page.tsx";
import { MUTED, messagesFor, PAGE } from "./parts.tsx";
import { SignDialog } from "./sign-parts.tsx";
import { type ClientGroup, useClientSpec } from "./use-client-spec.ts";

/** What a change request is about: a group, or one of its features by its place (from 0). */
type Asking = { readonly group: ClientGroup; readonly feature?: number };

/** She may ask for a change on the group now: the version waits for her, it is not validated, no request waits. */
const mayAsk = (canRequest: boolean, group: ClientGroup): boolean =>
  canRequest && !group.validated && !group.changes.some((change) => change.answer === null);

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
  const [asking, setAsking] = useState<Asking | null>(null);
  const [sent, setSent] = useState("");
  const [signing, setSigning] = useState(false);
  // The project's name, for the signing dialog (`Portail de réservation · avec Atelier Lumière`).
  const [project, setProject] = useState("");
  useEffect(() => {
    if (!signing || project || !host.projectId) return;
    host.call<{ name: string }>("projects.get", { projectId: host.projectId }).then(
      (read) => setProject(read.name),
      () => undefined,
    );
  }, [signing, project, host]);
  // Coming back to the window reads it again, quietly: the team may have answered meanwhile.
  const first = useRef(true);
  useEffect(() => {
    if (first.current && load.phase === "ready") void reload(true);
    first.current = false;
  }, [load.phase, reload]);
  const spec = load.phase === "ready" ? load.spec : undefined;
  const group = place.group ? spec?.groups.find((item) => item.id === place.group) : undefined;
  const feature = group && place.feature !== undefined ? group.features[place.feature] : undefined;
  // "Ce qui change" (KO-608), once a version is handed to her after a signed one; else the list.
  const changes = place.changes && !group ? (spec?.whatChanges ?? undefined) : undefined;
  const change =
    group && place.feature !== undefined
      ? spec?.whatChanges?.changes.find(
          (card) => card.group.id === group.id && card.feature === (place.feature ?? 0) + 1,
        )
      : undefined;
  useKokloPage(
    spec
      ? {
          title:
            feature?.title ??
            group?.title ??
            (changes ? m["functional.changes.title"]() : m["functional.client.group"]()),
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
    changes
      ? { id: "changes", label: m["functional.changes.title"]() }
      : {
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
  const askedFeature =
    asking?.feature === undefined ? undefined : asking.group.features[asking.feature];
  // FinMarieChangement: "Demander un changement" on a group or one of its features; the group reads it once sent.
  const dialog =
    spec && asking ? (
      <ChangeDialog
        open
        about={
          askedFeature
            ? m["functional.change.aboutFeature"]({
                feature: askedFeature.title,
                group: asking.group.title,
              })
            : asking.group.title
        }
        agency={spec.agency}
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        onSend={async (text) => {
          await host.call("functional.requestChange", {
            projectId: host.projectId,
            group: asking.group.id,
            ...(asking.feature === undefined ? {} : { feature: asking.feature + 1 }),
            text,
          });
          setSent(m["functional.change.sent"]());
          await reload(true);
        }}
        errorText={(error) => host.proposalErrorText(error)}
        m={m}
      />
    ) : null;
  const status = (
    <p role="status" className="ko-visually-hidden">
      {sent}
    </p>
  );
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
          canRequest={mayAsk(spec.canRequest, group)}
          onBack={() => navigate(clientGroupRoute(group.id))}
          onOpen={(index) => navigate(clientFeatureRoute(group.id, index))}
          onAsk={ask}
          onRequestChange={() => {
            setSent("");
            setAsking({ group, feature: at });
          }}
          change={change}
          onValidateChange={
            change && spec.canValidate
              ? async () => {
                  await host.call("functional.validateChange", {
                    projectId: host.projectId,
                    group: group.id,
                    feature: change.feature,
                    fingerprint: change.fingerprint,
                  });
                  await reload(true);
                  host.changed?.();
                }
              : undefined
          }
          errorText={(error) => host.proposalErrorText(error)}
          m={m}
        />
        {status}
        {dialog}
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
          canRequest={mayAsk(spec.canRequest, group)}
          onBack={() => navigate(CLIENT_HOME)}
          onOpen={(index) => navigate(clientFeatureRoute(group.id, index))}
          onValidate={() =>
            host.call("functional.validateGroup", { projectId: host.projectId, group: group.id })
          }
          onValidated={() => reload(true)}
          errorText={(error) => host.proposalErrorText(error)}
          onAsk={ask}
          onRequestChange={() => {
            setSent("");
            setAsking({ group });
          }}
          m={m}
        />
        {status}
        {dialog}
      </>
    );
  }
  // FinMarieSigner: her signature, the version's content no longer moves (KO-605).
  const signDialog = (
    <SignDialog
      open={signing}
      spec={spec}
      project={project}
      onOpenChange={setSigning}
      onSign={async () => {
        await host.call("versions.approve", {
          projectId: host.projectId,
          version: spec.version ?? undefined,
        });
        setSent(m["functional.client.signedNow"]({ version: spec.version ?? "" }));
        await reload(true);
        host.changed?.();
      }}
      errorText={(error) => host.proposalErrorText(error)}
      m={m}
    />
  );
  const sign = () => {
    setSent("");
    setSigning(true);
  };
  if (changes) {
    return (
      <>
        {breadcrumb}
        <ChangesPage
          spec={spec}
          changes={changes}
          onOpen={(id, at) => navigate(clientFeatureRoute(id, at - 1))}
          onSign={sign}
          m={m}
        />
        {signDialog}
        {status}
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
        onSign={sign}
        m={m}
      />
      {signDialog}
      {status}
    </>
  );
}
