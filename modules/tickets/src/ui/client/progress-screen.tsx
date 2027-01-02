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
import { ticketsMessages } from "../../messages.ts";
import type { ProgressRead } from "../../operations/progress.ts";
import { ChangeDialog } from "./change-dialog.tsx";
import { FeaturePage, GroupPage, OverviewPage } from "./progress-pages.tsx";
import { type Messages, MUTED, PAGE, type ProgressGroup } from "./progress-parts.tsx";

/** A group's page, and one of its features by its place (from 1: her numbers, never the agency's). */
export const groupRoute = (group: string) => `/group/${encodeURIComponent(group)}`;
export const featureRoute = (group: string, index: number) => `${groupRoute(group)}/${index + 1}`;

export type Place =
  | { readonly kind: "overview" }
  | { readonly kind: "group"; readonly group: string }
  | { readonly kind: "feature"; readonly group: string; readonly index: number };

/** The page a path names: the overview, a group, or a feature of a group (its place, from 0). */
export function placeOf(path: string): Place {
  const parts = (path.split("?")[0] ?? "").split("/").filter(Boolean);
  if (parts[0] !== "group" || !parts[1]) return { kind: "overview" };
  const group = decodeURIComponent(parts[1]);
  const index = Number(parts[2]);
  return parts[2] && Number.isInteger(index) && index >= 1
    ? { kind: "feature", group, index: index - 1 }
    : { kind: "group", group };
}

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly data: ProgressRead };

/** `tickets.progress`, read again when the tickets change; what was read stays when a later read fails. */
function useProgress() {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<ProgressRead>("tickets.progress", { projectId }).then(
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

/** `Ce que fera votre site` in the sidebar: each group and its features ready out of all (`3 sur 3`). */
function GroupsSidebar({
  groups,
  current,
  onNavigate,
  m,
}: {
  groups: readonly ProgressGroup[];
  current: string | null;
  onNavigate(path: string): void;
  m: Messages;
}) {
  if (groups.length === 0) return null;
  return (
    <WindowSidebarSection
      label={m["tickets.progress.groups"]()}
      entries={groups.map((group) => ({
        id: group.id,
        label: group.title,
        count: m["tickets.progress.count"](group),
        current: current === group.id,
        onSelect: () => onNavigate(groupRoute(group.id)),
      }))}
    />
  );
}

/**
 * Marie's `Avancement` (KO-912, boards FinMarieAvancement, FinMarieAvancementGroupe, FinMarieAvancementFonctionnalite,
 * FinMarieAvancementSombre): how far the construction of the version she signed is, in her words. `Vue d’ensemble`, a
 * group's features and a feature's criteria, each with its readiness; never a ticket, a person or an agent.
 */
export default function ProgressScreen({ path, navigate }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(ticketsMessages, locale), [locale]);
  const host = useModuleHost();
  const { openPanel } = useShell();
  const { state, reload } = useProgress();
  const [asking, setAsking] = useState<{ group: ProgressGroup; index: number } | null>(null);
  const [sent, setSent] = useState("");
  const place = placeOf(path);
  const data = state.kind === "read" ? state.data : undefined;
  const group =
    place.kind === "overview" ? undefined : data?.groups.find((item) => item.id === place.group);
  const feature = place.kind === "feature" ? group?.features[place.index] : undefined;
  const title = m["tickets.progress.title"]();
  const trail = (
    <WindowBreadcrumb
      label={m["tickets.client.trail"]()}
      items={[
        place.kind === "overview" || !group
          ? { id: "overview", label: title }
          : { id: "overview", label: title, onSelect: () => navigate("/") },
        ...(group
          ? [
              feature
                ? {
                    id: "group",
                    label: group.title,
                    onSelect: () => navigate(groupRoute(group.id)),
                  }
                : { id: "group", label: group.title },
            ]
          : []),
        ...(group && feature ? [{ id: "feature", label: feature.title }] : []),
      ]}
    />
  );
  const sidebar = data ? (
    <GroupsSidebar groups={data.groups} current={group?.id ?? null} onNavigate={navigate} m={m} />
  ) : null;
  const status = (
    <p role="status" className="ko-visually-hidden">
      {sent}
    </p>
  );
  if (state.kind === "loading") {
    return (
      <>
        {trail}
        <div style={PAGE}>
          <SkeletonList label={m["tickets.progress.loading"]()} />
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
            <span>{m["tickets.progress.failed"]()}</span>
            <Button size="sm" onClick={reload}>
              {m["tickets.progress.retry"]()}
            </Button>
          </div>
        </div>
      </>
    );
  }
  if (!data.brokenDown) {
    return (
      <>
        {trail}
        <div style={{ ...PAGE, alignItems: "center", justifyContent: "center", gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>
            {m["tickets.progress.notYet"]()}
          </h1>
          <p style={{ ...MUTED, maxInlineSize: 440, textAlign: "center" }}>
            {m["tickets.progress.notYetLead"]()}
          </p>
        </div>
      </>
    );
  }
  const gone = place.kind !== "overview" && (!group || (place.kind === "feature" && !feature));
  return (
    <>
      {trail}
      {sidebar}
      {status}
      <div style={PAGE}>
        {gone ? (
          <p style={MUTED}>{m["tickets.progress.gone"]()}</p>
        ) : place.kind === "overview" || !group ? (
          <OverviewPage data={data} onGroup={(id) => navigate(groupRoute(id))} m={m} />
        ) : place.kind === "feature" ? (
          <FeaturePage
            key={`${group.id}-${place.index}`}
            group={group}
            index={place.index}
            canRequest={data.canRequest}
            onBack={() => navigate(groupRoute(group.id))}
            onOpen={(index) => navigate(featureRoute(group.id, index))}
            onAsk={() => openPanel("koklo")}
            onRequestChange={() => {
              setSent("");
              setAsking({ group, index: place.index });
            }}
            m={m}
          />
        ) : (
          <GroupPage
            key={group.id}
            group={group}
            onBack={() => navigate("/")}
            onFeature={(index) => navigate(featureRoute(group.id, index))}
            m={m}
          />
        )}
      </div>
      {asking ? (
        <ChangeDialog
          about={m["tickets.change.about"]({
            feature: asking.group.features[asking.index]?.title ?? "",
            group: asking.group.title,
          })}
          onClose={() => setAsking(null)}
          onSend={async (text) => {
            await host.call("functional.requestChange", {
              projectId: host.projectId,
              group: asking.group.id,
              feature: asking.index + 1,
              text,
            });
            setAsking(null);
            setSent(m["tickets.change.sent"]());
          }}
          errorText={(error) => host.proposalErrorText(error)}
          m={m}
        />
      ) : null}
    </>
  );
}
