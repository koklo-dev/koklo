import { useModuleHost } from "@koklo/shell";
import { Badge, Button, ConfirmDialog, SkeletonList } from "@koklo/ui";
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { type FeatureDetail, type FunctionalApi, type GroupLine, isLockedVersion } from "./api.ts";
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
  /**
   * Opens the proposal's page in the Review, where Koklo's proposals are reviewed (KO-504); absent where the person has
   * no Review app: the sheet then keeps or sets aside the proposal itself (KO-405).
   */
  onReview?: ((feature: string) => void) | undefined;
  /** Back to a group's page. */
  onBack(group: string): void;
  /** The group the loaded feature is in, for the window's trail and left bar. */
  onGroup(shown: { feature: string; group: string }): void;
  m: Messages;
}

/** The sheet of one feature (board FinCadrageFonctionnalite), edited in place and saved as typed. */
function FeatureEditor({ detail, groups, api, onSaved, onReview, onBack, onGroup, m }: SheetProps) {
  const { canWrite, versions, feature, state: standing } = detail;
  const [group, setGroup] = useState(feature.group);
  const [plannedFor, setPlannedFor] = useState(feature.plannedFor);
  const [asking, setAsking] = useState(false);
  const [describing, setDescribing] = useState(false);
  useEffect(() => onGroup({ feature: feature.id, group }), [feature.id, group, onGroup]);
  const state = useRecord<Sheet>(
    feature.id,
    { value: sheetOf(feature), version: feature.version },
    {
      valid,
      save: async (value, baseVersion) => {
        const out = await api.updateFeature({ feature: feature.id, baseVersion, ...value });
        // Changing what Koklo proposed accepts it as modified (KO-503).
        if (out.feature.reviewed !== null) setProposed(false);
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
  const planned = versions.find((item) => item.number === plannedFor);
  const signed = planned?.signed === true;
  const locked = planned !== undefined && isLockedVersion(planned);
  const open = versions.filter(
    (item) => !isLockedVersion(item) && (!item.dismissed || item.number === plannedFor),
  );
  // Koklo's proposal, until the person keeps or dismisses it (KO-405).
  const [proposed, setProposed] = useState(standing === "to_review");
  // What a signed (ADR 0003) or frozen version holds does not change: it is read, with no edit control.
  const editable = canWrite && !locked;
  const readOnly = !editable || state.busy || state.conflict !== null;
  const touched = useRef(false);
  touched.current ||= state.save !== "saved";
  return (
    <div style={{ ...PAGE, gap: 22 }}>
      <div style={{ display: "grid", gap: 10 }}>
        <div style={{ ...ROW, marginBlockStart: -1 }}>
          <span style={{ ...NUMBER, fontSize: 14 }}>{feature.id}</span>
          <span style={{ ...MUTED, fontSize: 14 }}>{groupTitle}</span>
          {locked ? (
            <Badge tone="new">
              {m["functional.feature.frozenFor"]({ version: plannedFor as string })}
            </Badge>
          ) : proposed ? (
            <Badge tone="changed">{m["functional.feature.proposed"]()}</Badge>
          ) : (
            <Badge>{m["functional.feature.written"]()}</Badge>
          )}
          {editable && touched.current ? (
            <SaveLine save={state.save} m={m} onRetry={() => void session.flush()} />
          ) : null}
        </div>
        {editable ? (
          <>
            <input
              aria-label={m["functional.feature.title"]()}
              value={value.title}
              maxLength={200}
              readOnly={readOnly}
              onChange={(event) => edit({ title: event.target.value })}
              style={{
                ...FIELD,
                marginBlockStart: 3,
                paddingBlock: 0,
                fontSize: 30,
                lineHeight: 1.2,
                fontWeight: 600,
                letterSpacing: "-0.02em",
              }}
            />
            <input
              aria-label={m["functional.feature.summary"]()}
              placeholder={m["functional.feature.summary"]()}
              value={value.summary}
              maxLength={500}
              readOnly={readOnly}
              onChange={(event) => edit({ summary: event.target.value })}
              style={{
                ...FIELD,
                ...MUTED,
                marginBlockStart: 1,
                paddingBlock: 0,
                fontSize: 17,
                lineHeight: 1.4,
              }}
            />
            {value.description || describing ? (
              <textarea
                aria-label={m["functional.feature.description"]()}
                placeholder={m["functional.feature.description"]()}
                value={value.description}
                maxLength={20000}
                rows={2}
                readOnly={readOnly}
                onChange={(event) => edit({ description: event.target.value })}
                style={
                  {
                    ...FIELD,
                    fontSize: 15,
                    lineHeight: 1.5,
                    fieldSizing: "content",
                  } as CSSProperties
                }
              />
            ) : null}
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
          {editable ? (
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
          {canWrite && plannedFor !== null ? (
            <span style={{ ...MUTED, fontSize: 14 }}>
              {m[
                signed
                  ? "functional.feature.signed"
                  : locked
                    ? "functional.feature.lockedByFreeze"
                    : "functional.feature.editableUntil"
              ]({ version: plannedFor })}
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
      <div style={ROW}>
        <Button variant="quiet" icon="chevron_left" onClick={() => onBack(group)}>
          {m["functional.feature.back"]()}
        </Button>
        {proposed && !locked && onReview && plannedFor ? (
          <Button
            variant="primary"
            trailingIcon="arrow_forward"
            onClick={() => onReview(feature.id)}
          >
            {m["functional.review.inReview"]()}
          </Button>
        ) : editable && proposed ? (
          <>
            <Button
              variant="primary"
              icon="check"
              disabled={state.busy}
              onClick={() =>
                void session.act(async (baseVersion) => {
                  const out = await api.acceptProposed({ proposal: feature.id, baseVersion });
                  setProposed(false);
                  onSaved();
                  return out.version;
                })
              }
            >
              {m["functional.review.keep"]()}
            </Button>
            <Button
              icon="close"
              disabled={state.busy}
              onClick={() =>
                void session.act(async (baseVersion) => {
                  await api.dismissProposed({ proposal: feature.id, baseVersion });
                  onSaved();
                  onBack(group);
                  return undefined;
                })
              }
            >
              {m["functional.review.dismiss"]()}
            </Button>
          </>
        ) : null}
        {editable ? (
          <>
            {value.description || describing ? null : (
              <Button variant="quiet" icon="add" onClick={() => setDescribing(true)}>
                {m["functional.feature.describe"]()}
              </Button>
            )}
            <label htmlFor={moveId} style={{ ...MUTED, marginInlineStart: "auto" }}>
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
            <Button size="sm" icon="delete" disabled={state.busy} onClick={() => setAsking(true)}>
              {m["functional.feature.delete"]()}
            </Button>
          </>
        ) : null}
      </div>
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
  // Someone froze or reopened it: the versions are read again, the sheet and what is being typed stay.
  const host = useModuleHost();
  useEffect(
    () =>
      host.onChanged?.(() => {
        api.get(id).then(setLoad, () => undefined);
      }),
    [host.onChanged, api, id],
  );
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
