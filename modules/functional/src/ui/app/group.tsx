import { Button, ConfirmDialog, IconButton, Pagination, Table, usePagination } from "@koklo/ui";
import { useState } from "react";
import type { FeatureLine, FunctionalApi, GroupLine, SpecVersion } from "./api.ts";
import { type Messages, paginationLabels, versionLabel } from "./labels.ts";
import { ConflictPanel, CreateDialog, SaveLine, VersionFilter } from "./parts.tsx";
import { FIELD, H1, MUTED, NUMBER, PAGE, ROW } from "./styles.ts";
import { useRecord } from "./use-record.ts";

type Header = { readonly title: string; readonly description: string };

const textOf = (header: Header) => `${header.title}\n${header.description}`;

/** The group's title and description, saved as typed. */
function GroupHeader({
  group,
  version,
  api,
  canWrite,
  counts,
  onSaved,
  onDelete,
  m,
}: {
  group: GroupLine;
  version: number;
  api: FunctionalApi;
  canWrite: boolean;
  counts: string;
  onSaved(): void;
  onDelete(baseVersion: number): Promise<void>;
  m: Messages;
}) {
  const state = useRecord<Header>(
    group.id,
    { value: { title: group.title, description: group.description }, version },
    {
      valid: (value) => value.title.trim() !== "",
      save: async (value, baseVersion) => {
        const out = await api.updateGroup({ group: group.id, baseVersion, ...value });
        onSaved();
        return out.group.version;
      },
      read: async () => {
        const found = (await api.list()).groups.find((item) => item.id === group.id);
        return found?.version
          ? {
              value: { title: found.title, description: found.description },
              version: found.version,
            }
          : null;
      },
    },
  );
  const { session, value } = state;
  const [asking, setAsking] = useState(false);
  if (!canWrite) {
    return (
      <div style={{ flex: 1, minInlineSize: 0 }}>
        <h1 style={H1}>{group.title}</h1>
        <p style={MUTED}>{[group.description, counts].filter(Boolean).join(" · ")}</p>
      </div>
    );
  }
  return (
    <div style={{ flex: 1, minInlineSize: 0, display: "grid", gap: 4 }}>
      <div style={ROW}>
        <input
          aria-label={m["functional.group.name"]()}
          value={value.title}
          maxLength={120}
          readOnly={state.busy}
          onChange={(event) => session.edit({ ...value, title: event.target.value })}
          style={{ ...FIELD, ...H1, inlineSize: "auto", flex: 1, minInlineSize: 200 }}
        />
        <SaveLine save={state.save} m={m} onRetry={() => void session.flush()} />
        <Button size="sm" icon="delete" disabled={state.busy} onClick={() => setAsking(true)}>
          {m["functional.group.delete"]()}
        </Button>
      </div>
      <input
        aria-label={m["functional.group.description"]()}
        placeholder={m["functional.group.description"]()}
        value={value.description}
        maxLength={500}
        readOnly={state.busy}
        onChange={(event) => session.edit({ ...value, description: event.target.value })}
        style={{ ...FIELD, ...MUTED }}
      />
      <span style={{ ...MUTED, fontSize: 14 }}>{counts}</span>
      {state.actionFailed ? <p role="alert">{m["functional.page.actionFailed"]()}</p> : null}
      {state.conflict ? (
        <ConflictPanel
          title={value.title}
          mine={textOf(value)}
          theirs={textOf(state.conflict.value)}
          m={m}
          onChoose={(choice) => void session.resolve(choice)}
        />
      ) : null}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        tone="danger"
        title={m["functional.group.deleteTitle"]({ title: value.title })}
        description={m["functional.group.deleteText"]({ count: group.featureCount })}
        confirmLabel={m["functional.confirm.delete"]()}
        cancelLabel={m["functional.confirm.cancel"]()}
        onConfirm={() =>
          void session.act(async (baseVersion) => {
            await onDelete(baseVersion);
            return undefined;
          })
        }
      />
    </div>
  );
}

/** One group: its features as a list (the paginated list of KO-404 builds on it). */
export function GroupView({
  group,
  features,
  versions,
  version,
  onVersion,
  canWrite,
  api,
  onSaved,
  onBack,
  onOpen,
  m,
}: {
  group: GroupLine;
  /** The group's features in the version shown. */
  features: readonly FeatureLine[];
  versions: readonly SpecVersion[];
  version: string;
  onVersion(version: string): void;
  canWrite: boolean;
  api: FunctionalApi;
  onSaved(): void;
  onBack(): void;
  onOpen(feature: string): void;
  m: Messages;
}) {
  const [creating, setCreating] = useState(false);
  const { rows, pagination } = usePagination(features);
  const counts = `${m["functional.groups.features"]({ count: features.length })} · ${m[
    "functional.groups.criteria"
  ]({ count: features.reduce((sum, feature) => sum + feature.criteriaCount, 0) })}`;
  return (
    <div style={PAGE}>
      <div style={{ ...ROW, alignItems: "flex-start", flexWrap: "nowrap", gap: 14 }}>
        <IconButton icon="chevron_left" label={m["functional.group.back"]()} onClick={onBack} />
        <GroupHeader
          key={group.id}
          group={group}
          version={group.version ?? 1}
          api={api}
          canWrite={canWrite && group.version !== null}
          counts={counts}
          onSaved={onSaved}
          onDelete={async (baseVersion) => {
            await api.deleteGroup({ group: group.id, baseVersion });
            onBack();
          }}
          m={m}
        />
      </div>
      <div style={{ ...ROW, justifyContent: "space-between" }}>
        <VersionFilter versions={versions} value={version} onChange={onVersion} m={m} />
        {canWrite && group.version !== null ? (
          <Button icon="add" onClick={() => setCreating(true)}>
            {m["functional.group.add"]()}
          </Button>
        ) : null}
      </div>
      <Table
        label={m["functional.group.table"]()}
        rows={rows}
        rowKey={(feature) => feature.id}
        onRowClick={(feature) => onOpen(feature.id)}
        empty={<p style={MUTED}>{m["functional.group.none"]()}</p>}
        columns={[
          {
            id: "number",
            header: m["functional.group.colNumber"](),
            width: "90px",
            cell: (feature) => <span style={NUMBER}>{feature.id}</span>,
          },
          {
            id: "feature",
            header: m["functional.group.colFeature"](),
            cell: (feature) => (
              <span>
                <strong>{feature.title}</strong>
                {feature.summary ? <span style={MUTED}> · {feature.summary}</span> : null}
              </span>
            ),
          },
          {
            id: "criteria",
            header: m["functional.groups.colCriteria"](),
            width: "110px",
            cell: (feature) => m["functional.groups.criteria"]({ count: feature.criteriaCount }),
          },
          {
            id: "version",
            header: m["functional.group.colVersion"](),
            width: "110px",
            kind: "version",
            cell: (feature) => versionLabel(m, feature.plannedFor),
          },
          {
            id: "state",
            header: m["functional.groups.colState"](),
            width: "100px",
            cell: () => m["functional.feature.written"](),
          },
        ]}
      />
      {features.length > 0 ? (
        <Pagination
          {...pagination}
          labels={{ ...paginationLabels(m), navigation: m["functional.group.pages"]() }}
          formatRange={(range) => m["functional.page.range"](range)}
        />
      ) : null}
      <CreateDialog
        open={creating}
        onOpenChange={setCreating}
        title={m["functional.form.newFeature"]()}
        lineLabel={m["functional.form.summary"]()}
        create={async (title, summary) => {
          const { feature } = await api.createFeature({ group: group.id, title, summary });
          onOpen(feature.id);
        }}
        m={m}
      />
    </div>
  );
}
