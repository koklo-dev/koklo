import {
  Button,
  ConfirmDialog,
  DEFAULT_PER_PAGE,
  IconButton,
  Pagination,
  SkeletonList,
  Table,
} from "@koklo/ui";
import { type CSSProperties, type ReactNode, useRef, useState } from "react";
import type { FeatureLine, FunctionalApi, GroupLine, SpecVersion } from "./api.ts";
import { type Messages, paginationLabels, STATES, versionLabel } from "./labels.ts";
import { ConflictPanel, CreateDialog, chevronColumn, SaveLine, VersionFilter } from "./parts.tsx";
import {
  ACTIONS,
  BAR,
  ELLIPSIS,
  FIELD,
  FIT,
  H1,
  HEADING,
  MUTED,
  NUMBER,
  PAGE,
  ROW,
  STRONG,
} from "./styles.ts";
import { useRecord } from "./use-record.ts";

type Header = { readonly title: string; readonly description: string };

const textOf = (header: Header) => `${header.title}\n${header.description}`;

const SUBTITLE: CSSProperties = { ...MUTED, fontSize: 15 };

/** The group's title and description, saved as typed, laid out as the board reads them. */
function GroupHeader({
  group,
  version,
  api,
  canWrite,
  counts,
  onSaved,
  onDelete,
  asking,
  onAsking,
  m,
}: {
  group: GroupLine;
  version: number;
  api: FunctionalApi;
  canWrite: boolean;
  counts: string;
  onSaved(): void;
  onDelete(baseVersion: number): Promise<void>;
  /** The confirmation of the delete, asked from the bar under the title. */
  asking: boolean;
  onAsking(asking: boolean): void;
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
        const found = (await api.list({ pageSize: 0 })).groups.find((item) => item.id === group.id);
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
  // Nothing is said of saving until something was typed.
  const touched = useRef(false);
  touched.current ||= state.save !== "saved";
  if (!canWrite) {
    return (
      <div style={{ ...HEADING, flex: 1, minInlineSize: 0 }}>
        <h1 style={H1}>{group.title}</h1>
        <p style={SUBTITLE}>{[group.description, counts].filter(Boolean).join(" · ")}</p>
      </div>
    );
  }
  return (
    <div style={{ ...HEADING, gap: 3, flex: "1 1 320px", minInlineSize: 0 }}>
      <input
        aria-label={m["functional.group.name"]()}
        value={value.title}
        maxLength={120}
        readOnly={state.busy}
        onChange={(event) => session.edit({ ...value, title: event.target.value })}
        style={{ ...FIELD, ...H1, paddingBlock: 0, textOverflow: "ellipsis" }}
      />
      <div style={{ ...ROW, ...SUBTITLE, gap: 0 }}>
        <input
          aria-label={m["functional.group.description"]()}
          placeholder={m["functional.group.description"]()}
          value={value.description}
          maxLength={500}
          readOnly={state.busy}
          onChange={(event) => session.edit({ ...value, description: event.target.value })}
          style={
            {
              ...FIELD,
              inlineSize: "auto",
              maxInlineSize: "100%",
              fieldSizing: "content",
              textOverflow: "ellipsis",
              marginInlineEnd: 0,
              paddingInlineEnd: 0,
              paddingBlock: 0,
            } as CSSProperties
          }
        />
        <span style={{ whiteSpace: "pre", marginInlineStart: -1 }}> · {counts}</span>
        {touched.current ? (
          <SaveLine save={state.save} m={m} onRetry={() => void session.flush()} />
        ) : null}
      </div>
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
        onOpenChange={onAsking}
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

/**
 * What the Version column says (KO-604): the version a feature is planned for, "· nouvelle" when that is not the
 * project's first version, "· modifiée en v0.2.0" when a change of it is planned for a later one.
 */
export function versionCell(
  m: Messages,
  feature: Pick<FeatureLine, "plannedFor" | "evolvedIn">,
  versions: readonly SpecVersion[],
): string {
  const planned = feature.plannedFor;
  if (planned === null) return versionLabel(m, null);
  const changed = feature.evolvedIn ?? [];
  if (changed.length > 0) {
    return m["functional.group.versionChanged"]({
      version: planned,
      versions: changed.map((number) => `v${number}`).join(", "),
    });
  }
  return versions[0] !== undefined && versions[0].number !== planned
    ? m["functional.group.versionNew"]({ version: planned })
    : versionLabel(m, planned);
}

/** One group: its features as a list, ten a page (boards FinCadrageGroupe, FinCadrageGroupePage2). */
export function GroupView({
  group,
  features,
  total,
  page,
  onPage,
  loading,
  versions,
  version,
  onVersion,
  canWrite,
  plannedFor,
  api,
  onSaved,
  onBack,
  onOpen,
  search,
  m,
}: {
  group: GroupLine;
  /** The version a new feature takes; the current one when left out. */
  plannedFor?: string | undefined;
  /** The features of this page. */
  features: readonly FeatureLine[];
  /** How many match, on every page. */
  total: number;
  page: number;
  onPage(page: number): void;
  /** The rows of this group are still being read. */
  loading: boolean;
  versions: readonly SpecVersion[];
  version: string;
  onVersion(version: string): void;
  canWrite: boolean;
  api: FunctionalApi;
  onSaved(): void;
  onBack(): void;
  onOpen(feature: string): void;
  /** The search field of the header. */
  search: ReactNode;
  m: Messages;
}) {
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const counts = `${m["functional.groups.features"]({ count: group.featureCount })} · ${m[
    "functional.groups.criteria"
  ]({ count: group.criteriaCount })}`;
  const canAdd = canWrite && group.version !== null;
  // A group holding a frozen or signed feature is part of that version: its header is read.
  const editable = canAdd && !group.locked;
  return (
    <div style={PAGE}>
      <div style={{ ...ROW, gap: 14 }}>
        <IconButton
          icon="chevron_left"
          label={m["functional.group.back"]()}
          onClick={onBack}
          style={{
            border: "1px solid var(--ko-border)",
            borderRadius: 20,
            inlineSize: 40,
            blockSize: 40,
          }}
        />
        <GroupHeader
          key={group.id}
          group={group}
          version={group.version ?? 1}
          api={api}
          canWrite={editable}
          counts={counts}
          onSaved={onSaved}
          onDelete={async (baseVersion) => {
            await api.deleteGroup({ group: group.id, baseVersion });
            onBack();
          }}
          asking={deleting}
          onAsking={setDeleting}
          m={m}
        />
        <span style={{ marginBlockEnd: 3 }}>{search}</span>
      </div>
      <div style={BAR}>
        <VersionFilter versions={versions} value={version} onChange={onVersion} m={m} />
        {canAdd ? (
          <span style={ACTIONS}>
            <Button icon="add" onClick={() => setCreating(true)}>
              {m["functional.group.add"]()}
            </Button>
            {editable ? (
              <IconButton
                icon="delete"
                label={m["functional.group.delete"]()}
                onClick={() => setDeleting(true)}
              />
            ) : null}
          </span>
        ) : null}
      </div>
      {loading ? (
        <SkeletonList label={m["functional.page.loading"]()} />
      ) : (
        <div style={{ ...FIT, marginBlockEnd: -0.5 }}>
          <Table
            className="ko-table--list ko-table--stack"
            label={m["functional.group.table"]()}
            rows={features}
            rowKey={(feature) => feature.id}
            onRowClick={(feature) => onOpen(feature.id)}
            empty={<p style={MUTED}>{m["functional.group.none"]()}</p>}
            columns={[
              {
                id: "number",
                header: m["functional.group.colNumber"](),
                width: "102px",
                cell: (feature) => <span style={NUMBER}>{feature.id}</span>,
              },
              {
                id: "feature",
                header: m["functional.group.colFeature"](),
                cell: (feature) => (
                  <span
                    title={[feature.title, feature.summary].filter(Boolean).join(" · ")}
                    style={{ ...ELLIPSIS, display: "block" }}
                  >
                    <strong style={STRONG}>{feature.title}</strong>
                    {feature.summary ? (
                      <span style={{ ...MUTED, fontSize: 14 }}> · {feature.summary}</span>
                    ) : null}
                  </span>
                ),
              },
              {
                id: "criteria",
                header: m["functional.groups.colCriteria"](),
                width: "116px",
                cell: (feature) => (
                  <span style={{ ...MUTED, fontSize: 14 }}>
                    {m["functional.groups.criteria"]({ count: feature.criteriaCount })}
                  </span>
                ),
              },
              {
                id: "version",
                header: m["functional.group.colVersion"](),
                width: "166px",
                cell: (feature) => (
                  <span style={{ fontSize: 14 }}>{versionCell(m, feature, versions)}</span>
                ),
              },
              {
                id: "state",
                header: m["functional.groups.colState"](),
                width: "126px",
                cell: (feature) => (
                  <strong style={{ fontSize: 14, color: STATES[feature.state].color }}>
                    {m[STATES[feature.state].label]()}
                  </strong>
                ),
              },
              chevronColumn<FeatureLine>(m),
            ]}
          />
        </div>
      )}
      {!loading && total > 0 ? (
        <Pagination
          total={total}
          page={page}
          perPage={DEFAULT_PER_PAGE}
          onPageChange={onPage}
          labels={paginationLabels(m, m["functional.group.pages"]())}
          formatRange={(range) => m["functional.page.range"](range)}
        />
      ) : null}
      <CreateDialog
        open={creating}
        onOpenChange={setCreating}
        title={m["functional.form.newFeature"]()}
        lineLabel={m["functional.form.summary"]()}
        create={async (title, summary) => {
          const { feature } = await api.createFeature({
            group: group.id,
            title,
            summary,
            ...(plannedFor === undefined ? {} : { plannedFor }),
          });
          onOpen(feature.id);
        }}
        m={m}
      />
    </div>
  );
}
