import { Button, Icon, Modal, ReasonDialog, SkeletonList, Table } from "@koklo/ui";
import { type CSSProperties, type FormEvent, useId, useRef, useState } from "react";
import { firstNameOf } from "../../domain/spec.ts";
import { ProposalFailure, ProposalStep, type Proposing } from "./proposal.tsx";
import { H1, HEADING, LEAD, PAGE, ROW, STEPS } from "./styles.ts";
import type { Messages } from "./words.ts";

type StepRead = { readonly by: string; readonly name: string | null; readonly at: string };

/** A screen of the list as `design.screenList` gives it (KO-707). */
export interface ListRow {
  readonly id: string;
  /** The number it shows (the one validating gives it); null when set aside. */
  readonly number: string | null;
  readonly title: string;
  readonly purpose: string;
  readonly journey: { readonly id: string; readonly title: string } | null;
  readonly features: readonly string[];
  readonly state: string;
  readonly dismissed: {
    readonly by: string;
    readonly name: string | null;
    readonly at: string;
    readonly reason: string;
  } | null;
}

export interface ScreenListRead {
  readonly canWrite: boolean;
  readonly systemReady: boolean;
  readonly list: {
    readonly state: "proposed" | "accepted" | "validated";
    readonly proposed: StepRead | null;
    readonly accepted: StepRead | null;
    readonly validated: StepRead | null;
  } | null;
  readonly rows: readonly ListRow[];
  readonly journeys: readonly { readonly id: string; readonly title: string }[];
  readonly version: string | null;
  readonly features: readonly { readonly id: string; readonly title: string }[];
  readonly uncovered: readonly { readonly id: string; readonly title: string }[];
}

/** What "Ajouter un écran" sends (`design.addScreen`): an existing journey, a new one by its title, or none. */
export interface ScreenAdd {
  readonly title: string;
  readonly purpose: string;
  readonly journey: string | null;
  readonly newJourney?: string;
  readonly features: readonly string[];
}

const HEAD: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  flexWrap: "wrap",
  gap: 16,
};
const ACTIONS: CSSProperties = { ...ROW, gap: 8, marginInlineStart: "auto" };
const MUTED = "var(--ko-muted)";
// The board's rows are 45 px apart, its header 40 px.
const CELL: CSSProperties = { display: "block", paddingBlock: 2.9 };
const LINK: CSSProperties = {
  padding: 0,
  border: 0,
  background: "none",
  font: "inherit",
  fontSize: 15,
  fontWeight: 600,
  color: "var(--ko-text)",
  cursor: "pointer",
};
const FIELD: CSSProperties = { display: "flex", flexDirection: "column", gap: 6 };
const LABEL: CSSProperties = { fontWeight: 600, fontSize: 15 };
const INPUT: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  padding: "9px 12px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 15,
};
const NOTE: CSSProperties = {
  display: "flex",
  gap: 10,
  alignItems: "flex-start",
  margin: 0,
  padding: "14px 18px",
  borderRadius: 18,
  background: "var(--ko-sunken)",
  fontSize: 14,
  lineHeight: 1.5,
};

const Spinner = () => <span aria-hidden="true" className="ko-spinner" />;

/** A reason ends like a sentence: "pas de compte en v0.1.0." */
const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** Koklo at work on the list: what it does and that it takes a moment. */
function ListProgress({ another, m }: { another: boolean; m: Messages }) {
  return (
    <div role="status" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
      <Spinner />
      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <strong style={{ color: "var(--ko-koklo-text)" }}>
          {another ? m["design.list.proposingAnother"]() : m["design.list.proposing"]()}
        </strong>
        <span style={{ color: MUTED }}>{m["design.list.proposingNote"]()}</span>
      </span>
    </div>
  );
}

/** "Ajouter un écran": title, purpose, journey (one of the list's, a new one, or none) and the version's features. */
function AddScreenDialog({
  read,
  onClose,
  onAdd,
  m,
}: {
  read: ScreenListRead;
  onClose(): void;
  onAdd(add: ScreenAdd): Promise<boolean>;
  m: Messages;
}) {
  const [title, setTitle] = useState("");
  const [purpose, setPurpose] = useState("");
  const [journey, setJourney] = useState<string>(read.journeys[0]?.id ?? "");
  const [newJourney, setNewJourney] = useState("");
  const [features, setFeatures] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const ids = { title: useId(), purpose: useId(), journey: useId(), next: useId(), error: useId() };
  const NEW = "__new";
  const close = (open: boolean) => {
    if (!open && !busy) onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!title.trim()) {
      setFailure(m["design.list.titleEmpty"]());
      return;
    }
    if (journey === NEW && !newJourney.trim()) {
      setFailure(m["design.list.newJourneyEmpty"]());
      return;
    }
    setBusy(true);
    setFailure(null);
    void onAdd({
      title: title.trim(),
      purpose: purpose.trim(),
      journey: journey === NEW || journey === "" ? null : journey,
      ...(journey === NEW ? { newJourney: newJourney.trim() } : {}),
      features,
    }).then((added) => {
      setBusy(false);
      if (added) onClose();
      else setFailure(m["design.list.addFailed"]());
    });
  };
  return (
    <Modal
      open
      onOpenChange={close}
      title={m["design.list.addTitle"]()}
      subtitle={m["design.list.addSubtitle"]()}
      glyph="add"
      closeLabel={m["design.list.close"]()}
      initialFocus={first}
      width={520}
    >
      <form
        onSubmit={submit}
        style={{ display: "flex", flexDirection: "column", gap: 14, marginBlockStart: 16 }}
        aria-describedby={failure ? ids.error : undefined}
      >
        <div style={FIELD}>
          <label htmlFor={ids.title} style={LABEL}>
            {m["design.list.fieldTitle"]()}
          </label>
          <input
            ref={first}
            id={ids.title}
            style={INPUT}
            maxLength={120}
            value={title}
            placeholder={m["design.list.fieldTitleExample"]()}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div style={FIELD}>
          <label htmlFor={ids.purpose} style={LABEL}>
            {m["design.list.fieldPurpose"]()}
          </label>
          <input
            id={ids.purpose}
            style={INPUT}
            maxLength={300}
            value={purpose}
            placeholder={m["design.list.fieldPurposeExample"]()}
            onChange={(event) => setPurpose(event.target.value)}
          />
        </div>
        <div style={FIELD}>
          <label htmlFor={ids.journey} style={LABEL}>
            {m["design.list.fieldJourney"]()}
          </label>
          <select
            id={ids.journey}
            style={INPUT}
            value={journey}
            onChange={(event) => setJourney(event.target.value)}
          >
            {read.journeys.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
            <option value={NEW}>{m["design.list.journeyNew"]()}</option>
            <option value="">{m["design.list.noJourney"]()}</option>
          </select>
        </div>
        {journey === NEW ? (
          <div style={FIELD}>
            <label htmlFor={ids.next} style={LABEL}>
              {m["design.list.fieldNewJourney"]()}
            </label>
            <input
              id={ids.next}
              style={INPUT}
              maxLength={120}
              value={newJourney}
              onChange={(event) => setNewJourney(event.target.value)}
            />
          </div>
        ) : null}
        <fieldset style={{ ...FIELD, margin: 0, padding: 0, border: 0 }}>
          <legend style={{ ...LABEL, padding: 0, marginBlockEnd: 6 }}>
            {m["design.list.fieldFeatures"]()}
          </legend>
          {read.features.length === 0 ? (
            <span style={{ fontSize: 14, color: MUTED }}>
              {m["design.list.fieldFeaturesNone"]()}
            </span>
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 4,
                maxBlockSize: 190,
                overflowY: "auto",
                padding: "6px 10px",
                border: "1px solid var(--ko-border)",
                borderRadius: 12,
              }}
            >
              {read.features.map((feature) => (
                <label
                  key={feature.id}
                  style={{ ...ROW, gap: 8, fontSize: 14, flexWrap: "nowrap" }}
                >
                  <input
                    type="checkbox"
                    checked={features.includes(feature.id)}
                    onChange={(event) =>
                      setFeatures((current) =>
                        event.target.checked
                          ? [...current, feature.id]
                          : current.filter((id) => id !== feature.id),
                      )
                    }
                  />
                  <code style={{ fontFamily: "var(--ko-font-mono)", fontSize: 13 }}>
                    {feature.id}
                  </code>
                  <span>{feature.title}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
        {failure ? (
          <p
            id={ids.error}
            role="alert"
            style={{ margin: 0, fontSize: 14, color: "var(--ko-danger-text)" }}
          >
            {failure}
          </p>
        ) : null}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button variant="quiet" onClick={() => close(false)} disabled={busy}>
            {m["design.list.cancel"]()}
          </Button>
          <Button type="submit" variant="primary" disabled={busy} aria-busy={busy || undefined}>
            {busy ? m["design.list.adding"]() : m["design.list.addSubmit"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** The features of the version that no kept screen covers, said under the table before `Valider la liste`. */
function Uncovered({ read, m }: { read: ScreenListRead; m: Messages }) {
  const count = read.uncovered.length;
  if (count === 0 || read.features.length === 0) return null;
  return (
    <section style={NOTE} aria-labelledby="design-uncovered">
      <Icon name="info" size={20} style={{ flex: "0 0 auto", color: MUTED }} />
      <span style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <strong id="design-uncovered" style={{ fontWeight: 600 }}>
          {read.version
            ? m["design.list.uncovered"]({ count, version: read.version })
            : m["design.list.uncoveredNoVersion"]({ count })}
        </strong>
        <span>
          {read.uncovered.map((feature, index) => (
            <span key={feature.id}>
              {index > 0 ? " · " : ""}
              <code style={{ fontFamily: "var(--ko-font-mono)", fontSize: 13 }}>{feature.id}</code>{" "}
              {feature.title}
            </span>
          ))}
        </span>
        <span style={{ color: MUTED }}>{m["design.list.uncoveredNote"]()}</span>
      </span>
    </section>
  );
}

/**
 * The list of screens (board FinDesignListe, KO-707): its title and the sentence with the version's feature count,
 * `Ajouter un écran` and `Valider la liste`, the three steps (proposed with its counts, reviewed by the team with what was
 * set aside, validated by the client with her screens), then the table N° / Écran / Parcours / Fonctionnalités with
 * "Écarter" on each row; a set-aside row is struck through, says who set it aside and why, and offers "Rétablir". The
 * features no kept screen covers are said under it. Before the list exists: Koklo proposes it (or a screen is added by
 * hand) once the design system is accepted; before that, the page says the list waits for the charte.
 */
export function ScreenListPage({
  read,
  failed,
  onRetry,
  client,
  proposing,
  onPropose,
  onAdd,
  onDismiss,
  onRestore,
  onValidate,
  onOpenSystem,
  onAddKey,
  m,
}: {
  read: ScreenListRead | undefined;
  failed: boolean;
  onRetry(): void;
  /** The client's first name, or the catalog's word for her. */
  client: string;
  proposing: Proposing;
  onPropose(): void;
  onAdd(add: ScreenAdd): Promise<boolean>;
  onDismiss(id: string, reason: string): Promise<void>;
  onRestore(id: string): Promise<void>;
  /** Resolves false when the list could not be validated (it stays). */
  onValidate(): Promise<boolean>;
  onOpenSystem(): void;
  onAddKey(): void;
  m: Messages;
}) {
  const [adding, setAdding] = useState(false);
  const [dismissing, setDismissing] = useState<ListRow | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const running = proposing.kind === "running";
  if (!read) {
    return (
      <div style={PAGE}>
        <div style={HEADING}>
          <h1 style={H1}>{m["design.list.titleNone"]()}</h1>
        </div>
        {failed ? (
          <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span>{m["design.load.failed"]()}</span>
            <Button onClick={onRetry}>{m["design.load.retry"]()}</Button>
          </div>
        ) : (
          <SkeletonList label={m["design.load.loading"]()} />
        )}
      </div>
    );
  }
  const count = read.features.length;
  const lead = count > 0 ? m["design.list.lead"]({ count }) : m["design.list.leadNone"]();
  const addDialog = adding ? (
    <AddScreenDialog read={read} onClose={() => setAdding(false)} onAdd={onAdd} m={m} />
  ) : null;
  if (read.rows.length === 0) {
    return (
      <div style={PAGE}>
        <div style={{ ...HEADING, gap: 12, alignItems: "flex-start" }}>
          <h1 style={H1}>{m["design.list.titleNone"]()}</h1>
          {!read.systemReady ? (
            <>
              <p style={{ ...LEAD, maxInlineSize: 640 }}>{m["design.list.waitSystem"]()}</p>
              <Button onClick={onOpenSystem}>{m["design.list.openSystem"]()}</Button>
            </>
          ) : (
            <>
              <p style={{ ...LEAD, maxInlineSize: 640 }}>{m["design.list.empty"]()}</p>
              {!read.canWrite ? (
                <p style={{ ...LEAD, fontSize: 14 }}>{m["design.list.readOnly"]()}</p>
              ) : running ? (
                <ListProgress another={false} m={m} />
              ) : (
                <div style={ROW}>
                  <Button variant="primary" icon="auto_awesome" onClick={onPropose}>
                    {m["design.empty.propose"]()}
                  </Button>
                  <Button onClick={() => setAdding(true)}>{m["design.list.add"]()}</Button>
                </div>
              )}
              {proposing.kind === "failed" ? (
                <ProposalFailure failure={proposing} kept={false} onAddKey={onAddKey} m={m} />
              ) : null}
            </>
          )}
        </div>
        {addDialog}
      </div>
    );
  }
  const kept = read.rows.filter((row) => !row.dismissed);
  const dismissedCount = read.rows.length - kept.length;
  const journeyCount = new Set(read.rows.flatMap((row) => (row.journey ? [row.journey.id] : [])))
    .size;
  const proposed = read.list?.proposed;
  const open = read.list === null || read.list.state === "proposed";
  const editable = read.canWrite && open;
  const busy = running || acting !== null;
  const validate = async () => {
    setActing("validate");
    setFailure(null);
    const done = await onValidate();
    setActing(null);
    if (!done) setFailure(m["design.list.validateFailed"]());
  };
  const restore = async (row: ListRow) => {
    setActing(row.id);
    setFailure(null);
    try {
      await onRestore(row.id);
    } catch {
      setFailure(m["design.list.restoreFailed"]());
    } finally {
      setActing(null);
    }
  };
  return (
    <div style={{ ...PAGE, gap: 20 }}>
      <div style={HEAD}>
        <div style={{ ...HEADING, gap: 4, flex: "1 1 420px", maxInlineSize: 820 }}>
          <h1 style={H1}>{m["design.list.title"]()}</h1>
          <p style={{ ...LEAD, lineHeight: 1.47 }}>{lead}</p>
        </div>
        {editable ? (
          <div style={ACTIONS}>
            <Button disabled={busy} onClick={() => setAdding(true)} style={{ fontSize: 15 }}>
              {m["design.list.add"]()}
            </Button>
            <Button
              variant="primary"
              disabled={busy || kept.length === 0}
              aria-busy={acting === "validate" || undefined}
              onClick={() => void validate()}
              style={{ fontSize: 15 }}
            >
              {acting === "validate" ? m["design.list.validating"]() : m["design.list.validate"]()}
            </Button>
          </div>
        ) : null}
      </div>
      {failure ? (
        <p role="alert" style={{ margin: 0, fontSize: 14 }}>
          {failure}
        </p>
      ) : null}
      {running ? <ListProgress another m={m} /> : null}
      {proposing.kind === "failed" ? (
        <ProposalFailure failure={{ ...proposing }} kept onAddKey={onAddKey} m={m} />
      ) : null}
      <ol
        style={{ ...STEPS, padding: "15px 18px", marginBlockStart: -1 }}
        aria-label={m["design.list.steps"]()}
      >
        <ProposalStep
          state="done"
          number={1}
          name={
            proposed && proposed.by !== "koklo" && proposed.name
              ? m["design.list.stepProposedBy"]({ name: firstNameOf(proposed.name) })
              : m["design.list.stepProposed"]()
          }
          detail={
            journeyCount > 0
              ? m["design.list.stepCount"]({ screens: read.rows.length, journeys: journeyCount })
              : m["design.list.stepCountAlone"]({ screens: read.rows.length })
          }
        />
        <ProposalStep
          state={open ? "now" : "done"}
          number={2}
          name={m["design.list.stepReviewed"]()}
          detail={m["design.list.stepReviewedNow"]({ dismissed: dismissedCount })}
        />
        <ProposalStep
          state="todo"
          number={3}
          name={m["design.list.stepValidated"]({ client })}
          detail={m["design.list.stepValidatedWhen"]()}
        />
      </ol>
      <div style={{ containerType: "inline-size" }}>
        <Table
          className="ko-table--list ko-table--stack"
          label={m["design.list.table"]()}
          rows={read.rows}
          rowKey={(row) => row.id}
          columns={[
            {
              id: "number",
              header: m["design.list.colNumber"](),
              kind: "id",
              width: "8.6%",
              cell: (row) => (
                <span style={{ ...CELL, fontSize: 14 }}>
                  {row.number ?? (
                    <span aria-label={m["design.list.noNumber"]()} role="img">
                      –
                    </span>
                  )}
                </span>
              ),
            },
            {
              id: "screen",
              header: m["design.list.colScreen"](),
              width: "42%",
              cell: (row) => (
                <span style={{ ...CELL, overflow: "hidden", textOverflow: "ellipsis" }}>
                  <strong
                    style={{
                      fontWeight: 600,
                      ...(row.dismissed ? { textDecoration: "line-through", color: MUTED } : {}),
                    }}
                  >
                    {row.title}
                  </strong>
                  <span style={{ fontSize: 14, color: MUTED }}>
                    {" · "}
                    {row.dismissed
                      ? row.dismissed.name
                        ? m["design.list.dismissedBy"]({
                            name: firstNameOf(row.dismissed.name),
                            reason: sentence(row.dismissed.reason),
                          })
                        : m["design.list.dismissedByNobody"]({
                            reason: sentence(row.dismissed.reason),
                          })
                      : row.purpose}
                  </span>
                </span>
              ),
            },
            {
              id: "journey",
              header: m["design.list.colJourney"](),
              width: "19.2%",
              cell: (row) => (
                <span style={{ ...CELL, color: MUTED }}>
                  {row.journey?.title ?? m["design.list.noJourney"]()}
                </span>
              ),
            },
            {
              id: "features",
              header: m["design.list.colFeatures"](),
              cell: (row) => (
                <span style={{ ...CELL, color: MUTED }}>
                  {row.features.length > 0 ? row.features.join(", ") : m["design.list.noFeature"]()}
                </span>
              ),
            },
            {
              id: "action",
              header: <span className="ko-visually-hidden">{m["design.list.colAction"]()}</span>,
              width: "11.5%",
              cell: (row) =>
                editable ? (
                  <span style={{ ...CELL, textAlign: "end", paddingInlineEnd: 7 }}>
                    <button
                      type="button"
                      style={LINK}
                      disabled={busy}
                      aria-busy={acting === row.id || undefined}
                      aria-label={
                        row.dismissed
                          ? m["design.list.restoreLabel"]({ title: row.title })
                          : m["design.list.dismissLabel"]({ title: row.title })
                      }
                      onClick={() => (row.dismissed ? void restore(row) : setDismissing(row))}
                    >
                      {row.dismissed ? m["design.list.restore"]() : m["design.list.dismiss"]()}
                    </button>
                  </span>
                ) : null,
            },
          ]}
        />
      </div>
      <Uncovered read={read} m={m} />
      {editable && !running ? (
        <div style={ROW}>
          <Button variant="quiet" icon="auto_awesome" onClick={onPropose} disabled={busy}>
            {m["design.list.another"]()}
          </Button>
        </div>
      ) : null}
      {!read.canWrite ? (
        <p style={{ ...LEAD, fontSize: 14 }}>{m["design.list.readOnly"]()}</p>
      ) : null}
      {addDialog}
      <ReasonDialog
        open={dismissing !== null}
        onOpenChange={(value) => {
          if (!value) setDismissing(null);
        }}
        title={dismissing ? m["design.list.dismissTitle"]({ title: dismissing.title }) : ""}
        label={m["design.list.reason"]()}
        confirmLabel={m["design.list.dismiss"]()}
        cancelLabel={m["design.list.cancel"]()}
        closeLabel={m["design.list.close"]()}
        onConfirm={(reason) => (dismissing ? onDismiss(dismissing.id, reason) : Promise.resolve())}
        failed={() => m["design.list.dismissFailed"]()}
      />
    </div>
  );
}
