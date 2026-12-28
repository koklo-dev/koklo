import { Badge, Button, ConfirmDialog, IconButton, SkeletonList } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useCallback, useEffect, useId, useState } from "react";
import type { FeatureDetail, FunctionalApi, GroupLine } from "./api.ts";
import { Criteria } from "./criteria.tsx";
import { type Messages, versionLabel } from "./labels.ts";
import { ConflictPanel, SaveLine } from "./parts.tsx";
import { FIELD, MUTED, NUMBER, PAGE, ROW, SELECT } from "./styles.ts";
import { useRecord } from "./use-record.ts";

type Sheet = Pick<FeatureDetail["feature"], "title" | "summary" | "description" | "criteria">;

const sheetOf = ({ title, summary, description, criteria }: FeatureDetail["feature"]): Sheet => ({
  title,
  summary,
  description,
  criteria,
});

const textOf = (sheet: Sheet) =>
  [sheet.title, sheet.summary, sheet.description, ...sheet.criteria.map((c) => `${c.id} ${c.text}`)]
    .filter(Boolean)
    .join("\n");

const valid = (sheet: Sheet) =>
  sheet.title.trim() !== "" && sheet.criteria.every((criterion) => criterion.text.trim() !== "");

const TERM: CSSProperties = { color: "var(--ko-muted)" };
const DEFINITION: CSSProperties = {
  margin: 0,
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 10,
};

function Row({ term, children, muted }: { term: ReactNode; children: ReactNode; muted?: boolean }) {
  return (
    <>
      <dt style={TERM}>{term}</dt>
      <dd style={{ ...DEFINITION, ...(muted ? TERM : {}) }}>{children}</dd>
    </>
  );
}

interface SheetProps {
  detail: FeatureDetail;
  groups: readonly GroupLine[];
  api: FunctionalApi;
  onSaved(): void;
  /** Back to a group's page. */
  onBack(group: string): void;
  m: Messages;
}

/** The sheet of one feature (board FinCadrageFonctionnalite), edited in place and saved as typed. */
function FeatureEditor({ detail, groups, api, onSaved, onBack, m }: SheetProps) {
  const { canWrite, versions, feature } = detail;
  const [group, setGroup] = useState(feature.group);
  const [plannedFor, setPlannedFor] = useState(feature.plannedFor);
  const [asking, setAsking] = useState(false);
  const state = useRecord<Sheet>(
    feature.id,
    { value: sheetOf(feature), version: feature.version },
    {
      valid,
      save: async (value, baseVersion) => {
        const out = await api.updateFeature({ feature: feature.id, baseVersion, ...value });
        onSaved();
        return out.feature.version;
      },
      read: async () => {
        const theirs = (await api.get(feature.id)).feature;
        setGroup(theirs.group);
        setPlannedFor(theirs.plannedFor);
        return { value: sheetOf(theirs), version: theirs.version };
      },
    },
  );
  const { session, value } = state;
  const planId = useId();
  const moveId = useId();
  const edit = (change: Partial<Sheet>) => session.edit({ ...value, ...change });
  const groupTitle = groups.find((item) => item.id === group)?.title ?? group;
  const signed = versions.some((item) => item.signed && item.number === plannedFor);
  const open = versions.filter((item) => !item.signed);
  const readOnly = !canWrite || state.busy || state.conflict !== null;
  return (
    <div style={{ ...PAGE, gap: 22 }}>
      <div style={{ display: "grid", gap: 8 }}>
        <div style={ROW}>
          <IconButton
            icon="chevron_left"
            label={m["functional.feature.back"]()}
            onClick={() => onBack(group)}
          />
          <span style={{ ...NUMBER, fontSize: 14 }}>{feature.id}</span>
          <span style={{ ...MUTED, fontSize: 14 }}>{groupTitle}</span>
          <Badge>{m["functional.feature.written"]()}</Badge>
          {canWrite ? (
            <SaveLine save={state.save} m={m} onRetry={() => void session.flush()} />
          ) : null}
        </div>
        {canWrite ? (
          <>
            <input
              aria-label={m["functional.feature.title"]()}
              value={value.title}
              maxLength={200}
              readOnly={readOnly}
              onChange={(event) => edit({ title: event.target.value })}
              style={{ ...FIELD, fontSize: 30, fontWeight: 600, letterSpacing: "-0.02em" }}
            />
            <input
              aria-label={m["functional.feature.summary"]()}
              placeholder={m["functional.feature.summary"]()}
              value={value.summary}
              maxLength={500}
              readOnly={readOnly}
              onChange={(event) => edit({ summary: event.target.value })}
              style={{ ...FIELD, ...MUTED, fontSize: 17 }}
            />
            <textarea
              aria-label={m["functional.feature.description"]()}
              placeholder={m["functional.feature.description"]()}
              value={value.description}
              maxLength={20000}
              rows={2}
              readOnly={readOnly}
              onChange={(event) => edit({ description: event.target.value })}
              style={
                { ...FIELD, fontSize: 15, lineHeight: 1.5, fieldSizing: "content" } as CSSProperties
              }
            />
          </>
        ) : (
          <>
            <h1 style={{ margin: 0, fontSize: 30, fontWeight: 600, letterSpacing: "-0.02em" }}>
              {value.title}
            </h1>
            {value.summary ? <p style={{ ...MUTED, fontSize: 17 }}>{value.summary}</p> : null}
            {value.description ? (
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{value.description}</p>
            ) : null}
          </>
        )}
      </div>
      {state.conflict ? (
        <ConflictPanel
          title={value.title}
          mine={textOf(value)}
          theirs={textOf(state.conflict.value)}
          m={m}
          onChoose={(choice) => void session.resolve(choice)}
        />
      ) : null}
      <Criteria
        criteria={value.criteria}
        nextCriterion={feature.nextCriterion}
        editable={!readOnly}
        onChange={(criteria) => edit({ criteria })}
        m={m}
      />
      <dl
        style={{
          margin: 0,
          display: "grid",
          gridTemplateColumns: "160px 1fr",
          gap: "10px 16px",
          fontSize: 15,
        }}
      >
        <dt style={TERM}>
          <label htmlFor={planId}>{m["functional.feature.plannedFor"]()}</label>
        </dt>
        <dd style={DEFINITION}>
          {canWrite && !signed ? (
            <select
              id={planId}
              value={plannedFor ?? ""}
              disabled={state.busy}
              onChange={(event) => {
                const next = event.target.value;
                void session.act(async (baseVersion) => {
                  const out = await api.updateFeature({
                    feature: feature.id,
                    baseVersion,
                    plannedFor: next,
                  });
                  setPlannedFor(out.feature.plannedFor);
                  onSaved();
                  return out.feature.version;
                });
              }}
              style={SELECT}
            >
              {plannedFor === null ? (
                <option value="" disabled>
                  {m["functional.version.later"]()}
                </option>
              ) : null}
              {open.map((item) => (
                <option key={item.number} value={item.number}>
                  {versionLabel(m, item.number)}
                </option>
              ))}
            </select>
          ) : (
            <strong id={planId}>{versionLabel(m, plannedFor)}</strong>
          )}
          {canWrite && !signed && plannedFor !== null ? (
            <span style={{ ...MUTED, fontSize: 14 }}>
              {m["functional.feature.editableUntil"]({ version: plannedFor })}
            </span>
          ) : null}
        </dd>
        {feature.addedIn ? (
          <Row term={m["functional.feature.history"]()}>
            {m["functional.feature.addedIn"]({ version: feature.addedIn })}
          </Row>
        ) : null}
        {feature.source ? (
          <Row term={m["functional.feature.from"]()}>
            {m["functional.feature.source"]({
              page: feature.source.page.replace("pour-qui", "pourQui"),
              version: feature.source.version,
            })}
          </Row>
        ) : null}
        <Row term={m["functional.feature.screens"]()} muted>
          {m["functional.feature.screensLater"]()}
        </Row>
        <Row term={m["functional.feature.tests"]()} muted>
          {m["functional.feature.testsLater"]()}
        </Row>
      </dl>
      {state.actionFailed ? <p role="alert">{m["functional.page.actionFailed"]()}</p> : null}
      {canWrite ? (
        <div style={ROW}>
          <label htmlFor={moveId} style={MUTED}>
            {m["functional.feature.group"]()}
          </label>
          <select
            id={moveId}
            value={group}
            disabled={state.busy}
            onChange={(event) => {
              const next = event.target.value;
              void session.act(async (baseVersion) => {
                const out = await api.moveFeature({
                  feature: feature.id,
                  baseVersion,
                  group: next,
                });
                setGroup(out.feature.group);
                onSaved();
                return out.feature.version;
              });
            }}
            style={SELECT}
          >
            {groups
              .filter((item) => item.version !== null || item.id === group)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
          </select>
          {signed ? null : (
            <Button
              size="sm"
              icon="delete"
              disabled={state.busy}
              onClick={() => setAsking(true)}
              style={{ marginInlineStart: "auto" }}
            >
              {m["functional.feature.delete"]()}
            </Button>
          )}
        </div>
      ) : null}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        tone="danger"
        title={m["functional.feature.deleteTitle"]({ id: feature.id, title: value.title })}
        description={m["functional.feature.deleteText"]()}
        confirmLabel={m["functional.confirm.delete"]()}
        cancelLabel={m["functional.confirm.cancel"]()}
        onConfirm={() =>
          void session.act(async (baseVersion) => {
            await api.deleteFeature({ feature: feature.id, baseVersion });
            onBack(group);
            return undefined;
          })
        }
      />
    </div>
  );
}

/** Reads the feature, then shows its sheet. */
export function FeatureView({
  id,
  ...props
}: Omit<SheetProps, "detail"> & { readonly id: string }) {
  const { api, m } = props;
  const [load, setLoad] = useState<FeatureDetail | "loading" | "failed">("loading");
  // biome-ignore lint/correctness/useExhaustiveDependencies: the host's calls are stable for a project
  const read = useCallback(() => {
    setLoad("loading");
    api.get(id).then(setLoad, () => setLoad("failed"));
  }, [id]);
  useEffect(() => read(), [read]);
  if (load === "loading") {
    return (
      <div style={PAGE}>
        <SkeletonList label={m["functional.page.loading"]()} />
      </div>
    );
  }
  if (load === "failed") {
    return (
      <div role="alert" style={{ ...PAGE, alignItems: "flex-start" }}>
        <span>{m["functional.page.loadFailed"]()}</span>
        <Button size="sm" onClick={read}>
          {m["functional.page.retry"]()}
        </Button>
      </div>
    );
  }
  return <FeatureEditor detail={load} {...props} />;
}
