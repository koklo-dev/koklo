import type { ReviewProposal } from "@koklo/kit";
import { useModuleHost } from "@koklo/shell";
import {
  Badge,
  Button,
  ConfirmDialog,
  DeliverableSheet,
  Icon,
  Segmented,
  SkeletonList,
} from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { type Messages, shownId } from "./labels.ts";
import { type Draft, ProposalForm } from "./proposal-form.tsx";
import { BOX, H2, MUTED, NUMBER, PAGE, ROUND_BUTTON } from "./styles.ts";

/** The module's operations over one proposal, as `review.overview` names them (`functional.reviewProposal`…). */
export interface ProposalOperations {
  readonly read: string;
  readonly accept: string | null;
  readonly dismiss: string | null;
}

type Proposal = ReviewProposal["proposal"];
/** Where an engine deliverable's item is changed: a page of its module's app (KO-1306). */
export type ProposalOpen = NonNullable<Proposal["open"]>;
type Sibling = ReviewProposal["siblings"][number];

/** The proposal after `current` still to review in its group, the first ones again after the last; none when all are. */
export function nextToReview(siblings: readonly Sibling[], current: string): string | null {
  const at = siblings.findIndex((item) => item.id === current);
  const after = [...siblings.slice(at + 1), ...siblings.slice(0, Math.max(at, 0))];
  return after.find((item) => item.id !== current && item.state === "to_review")?.id ?? null;
}

/** The value of "Plus tard" in the choice of versions: a proposal planned for no version. */
const LATER = "later";

/** What the person sees while a decision is made, or why it was not. */
type Said =
  | { readonly kind: "conflict" }
  | { readonly kind: "refused"; readonly text: string }
  | null;

/** Where to go once a decision is made: the next proposal to review, or the group with what was said there. */
export interface Decided {
  readonly next: string | null;
  readonly group: string;
  readonly text: string;
}

/** Typing in a field, or holding a modifier: the keys are the person's words, not a move. */
const typing = (event: KeyboardEvent): boolean => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return true;
  const target = event.target as HTMLElement | null;
  if (!target) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
    target.closest('[role="dialog"], [role="alertdialog"]') !== null
  );
};

/** The state beside the number: the boards draw it 26 px tall, half a pixel lower than the line. */
const NUDGE_DOWN: CSSProperties = {
  blockSize: 26,
  marginBlock: -1,
  position: "relative",
  insetBlockStart: 0.5,
};
const TOP: CSSProperties = { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12 };
const SEPARATOR: CSSProperties = {
  inlineSize: 1,
  blockSize: 24,
  marginInline: 4,
  background: "var(--ko-border)",
};
const LINE: CSSProperties = {
  display: "flex",
  alignItems: "baseline",
  gap: 20,
  minBlockSize: 46.5,
  boxSizing: "border-box",
  padding: "11.75px 18px",
  borderBlockEnd: "1px solid var(--ko-border)",
  fontSize: 15,
  lineHeight: 1.45,
};
const WHY: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "auto 1fr",
  columnGap: 12,
  rowGap: 5,
  padding: "17px 18px 17px",
  borderRadius: 18,
  background: "var(--ko-koklo-bg)",
  fontSize: 15,
  lineHeight: 1.5,
};

/**
 * A proposal's page in the Review (boards FinRelectureProposition, FinRelectureSombre): where it stands in its group,
 * "Écarter", "Modifier" and "Accepter", the previous and next proposals (keys k and j); its number, group and state,
 * title and summary, `Prévu pour`, its criteria and why Koklo proposes it.
 */
export function ProposalPage({
  id,
  version,
  operations,
  onBack,
  onOpen,
  onDecided,
  onRead,
  onEdit,
  deliverable,
  m,
}: {
  id: string;
  version: string;
  /** The deliverable's name, for the back button while the proposal is not read, and `Modifier dans Données`. */
  deliverable: string;
  /** Opens the item's page in its module's app, where an engine deliverable's item is changed (KO-1306). */
  onEdit?: (open: ProposalOpen) => void;
  operations: ProposalOperations;
  /** Back to the proposal's group (or the deliverable, while it is not read). */
  onBack(group: string | undefined): void;
  /** Opens another proposal of the group. */
  onOpen(id: string): void;
  onDecided(decided: Decided): void;
  /** The proposal was read: the window's trail and sidebar show its group. */
  onRead(group: { readonly id: string; readonly title: string }): void;
  m: Messages;
}) {
  const host = useModuleHost();
  const [read, setRead] = useState<ReviewProposal | "failed" | "gone">();
  const latest = useRef(0);
  const load = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    host
      .call<ReviewProposal>(operations.read, { projectId: host.projectId, proposal: id, version })
      .then(
        (answer) => mine === latest.current && setRead(answer),
        (error: unknown) => {
          if (mine !== latest.current) return;
          const key = host.errorOf(error)?.key;
          setRead(key === "kit.error.notFound" ? "gone" : "failed");
        },
      );
  }, [host, operations.read, id, version]);
  useEffect(() => load(), [load]);
  const shown = typeof read === "object" ? read : undefined;
  const group = shown?.group;
  useEffect(() => {
    if (group) onRead(group);
  }, [group, onRead]);

  if (read === undefined) {
    return (
      <div style={PAGE}>
        <SkeletonList label={m["review.load.loading"]()} />
      </div>
    );
  }
  if (read === "failed" || read === "gone") {
    return (
      <div style={{ ...PAGE, gap: 16 }}>
        <div style={TOP}>
          <BackButton
            label={m["review.group.back"]({ deliverable })}
            onClick={() => onBack(undefined)}
          />
        </div>
        <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span>{m[read === "gone" ? "review.proposal.gone" : "review.load.failed"]()}</span>
          {read === "failed" ? (
            <Button size="sm" onClick={load}>
              {m["review.load.retry"]()}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }
  return (
    <Shown
      key={`${read.proposal.id}:${read.proposal.baseVersion}`}
      read={read}
      operations={operations}
      onBack={onBack}
      onOpen={onOpen}
      onDecided={onDecided}
      onReload={load}
      onEdit={onEdit}
      deliverable={deliverable}
      m={m}
    />
  );
}

function BackButton({ label, onClick }: { label: string; onClick(): void }) {
  return (
    <button type="button" style={ROUND_BUTTON} aria-label={label} title={label} onClick={onClick}>
      <Icon name="chevron_left" directional />
    </button>
  );
}

function Shown({
  read,
  operations,
  onBack,
  onOpen,
  onDecided,
  onReload,
  onEdit,
  deliverable,
  m,
}: {
  read: ReviewProposal;
  operations: ProposalOperations;
  onBack(group: string | undefined): void;
  onOpen(id: string): void;
  onDecided(decided: Decided): void;
  onReload(): void;
  onEdit: ((open: ProposalOpen) => void) | undefined;
  deliverable: string;
  m: Messages;
}) {
  const host = useModuleHost();
  const { proposal, group, siblings, versions } = read;
  const open = proposal.open;
  const toReview = proposal.state === "to_review";
  const canDecide = read.canWrite && toReview;
  const [planned, setPlanned] = useState(proposal.plannedFor ?? LATER);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const [asking, setAsking] = useState(false);
  const [editing, setEditing] = useState(false);
  const at = siblings.findIndex((item) => item.id === proposal.id);
  const previous = at > 0 ? siblings[at - 1]?.id : undefined;
  const next = at >= 0 ? siblings[at + 1]?.id : undefined;

  // k and j move up and down the group, as the arrows do; not while the person types or edits.
  const keys = useRef({ previous, next, editing, onOpen });
  keys.current = { previous, next, editing, onOpen };
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (typing(event) || keys.current.editing) return;
      const target =
        event.key === "j"
          ? keys.current.next
          : event.key === "k"
            ? keys.current.previous
            : undefined;
      if (!target) return;
      event.preventDefault();
      keys.current.onOpen(target);
    };
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  const failed = (error: unknown) => {
    if (host.errorOf(error)?.key === "kit.error.editedMeanwhile") setSaid({ kind: "conflict" });
    else
      setSaid({
        kind: "refused",
        text: host.proposalErrorText(error) ?? m["review.proposal.failed"](),
      });
  };
  const decided = (text: string) => {
    const following = nextToReview(siblings, proposal.id);
    // The counts move everywhere at once: this window, the Functional one, the desktop.
    host.changed?.();
    onDecided({
      next: following,
      group: group.id,
      text: following ? text : `${text} ${m["review.proposal.groupDone"]({ group: group.title })}`,
    });
  };
  const accept = (changes: Draft | null) => {
    if (!operations.accept) return;
    setBusy(true);
    setSaid(null);
    const plannedFor = planned === LATER ? null : planned;
    host
      .call(operations.accept, {
        projectId: host.projectId,
        proposal: proposal.id,
        baseVersion: proposal.baseVersion,
        ...(plannedFor === proposal.plannedFor ? {} : { plannedFor }),
        ...(changes ?? {}),
      })
      .then(
        () => decided(m["review.proposal.accepted"]({ id: shownId(proposal.id) })),
        (error: unknown) => {
          setBusy(false);
          failed(error);
        },
      );
  };
  const dismiss = () => {
    if (!operations.dismiss) return;
    setBusy(true);
    setSaid(null);
    host
      .call(operations.dismiss, {
        projectId: host.projectId,
        proposal: proposal.id,
        baseVersion: proposal.baseVersion,
      })
      .then(
        () => decided(m["review.proposal.dismissed"]({ id: shownId(proposal.id) })),
        (error: unknown) => {
          setBusy(false);
          failed(error);
        },
      );
  };

  const versionChoices = [
    ...versions.map((item) => ({
      value: item.number,
      label: m["review.proposal.version"]({ version: item.number }),
    })),
    { value: LATER, label: m["review.proposal.later"]() },
  ];
  const plannedLabel =
    proposal.plannedFor === null
      ? m["review.proposal.later"]()
      : m["review.proposal.version"]({ version: proposal.plannedFor });

  return (
    <div style={{ ...PAGE, gap: 0, maxInlineSize: 960 }}>
      <div
        style={{ ...TOP, marginBlockStart: -2 }}
        role="toolbar"
        aria-label={m["review.proposal.actions"]()}
      >
        <BackButton
          label={m["review.group.back"]({ deliverable: group.title })}
          onClick={() => onBack(group.id)}
        />
        <span style={{ ...MUTED, fontSize: 14, flex: "1 1 200px", marginInlineStart: 1 }}>
          {m["review.proposal.position"]({
            index: at + 1,
            total: siblings.length,
            group: group.title,
          })}
        </span>
        {canDecide && !editing ? (
          <>
            {operations.dismiss ? (
              <Button
                variant="quiet"
                disabled={busy}
                onClick={() => setAsking(true)}
                style={{ marginInlineEnd: 2, fontWeight: 500 }}
              >
                {m["review.proposal.dismiss"]()}
              </Button>
            ) : null}
            {operations.accept ? (
              <>
                {proposal.sheet ? (
                  // An engine deliverable's item is changed in its module's app, never here (KO-1306).
                  open && onEdit ? (
                    <Button
                      variant="quiet"
                      disabled={busy}
                      onClick={() => onEdit(open)}
                      style={{ fontWeight: 500 }}
                    >
                      {m["review.proposal.modifyIn"]({ deliverable })}
                    </Button>
                  ) : null
                ) : (
                  <Button
                    variant="quiet"
                    disabled={busy}
                    onClick={() => setEditing(true)}
                    style={{ fontWeight: 500 }}
                  >
                    {m["review.proposal.modify"]()}
                  </Button>
                )}
                <Button
                  variant="primary"
                  icon="check"
                  disabled={busy}
                  aria-busy={busy || undefined}
                  onClick={() => accept(null)}
                >
                  {m["review.proposal.accept"]()}
                </Button>
              </>
            ) : null}
            <span aria-hidden="true" style={SEPARATOR} />
          </>
        ) : null}
        <button
          type="button"
          style={ROUND_BUTTON}
          aria-label={m["review.proposal.previous"]()}
          title={m["review.proposal.previous"]()}
          aria-keyshortcuts="k"
          disabled={!previous}
          onClick={() => previous && onOpen(previous)}
        >
          <Icon name="keyboard_arrow_up" />
        </button>
        <button
          type="button"
          style={{ ...ROUND_BUTTON, marginInlineStart: -2 }}
          aria-label={m["review.proposal.next"]()}
          title={m["review.proposal.next"]()}
          aria-keyshortcuts="j"
          disabled={!next}
          onClick={() => next && onOpen(next)}
        >
          <Icon name="keyboard_arrow_down" />
        </button>
      </div>
      <p role="status" className="ko-visually-hidden">
        {busy ? m["review.proposal.accepting"]() : ""}
      </p>
      {said?.kind === "conflict" ? (
        <div
          role="alert"
          style={{ display: "flex", alignItems: "center", gap: 12, marginBlockStart: 16 }}
        >
          <span>{m["review.proposal.conflict"]()}</span>
          <Button size="sm" onClick={onReload}>
            {m["review.proposal.reload"]()}
          </Button>
        </div>
      ) : said?.kind === "refused" ? (
        <p role="alert" style={{ margin: "16px 0 0" }}>
          {said.text}
        </p>
      ) : null}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          marginBlockStart: 20,
        }}
      >
        <span style={{ ...NUMBER, fontSize: 14 }}>{shownId(proposal.id)}</span>
        <span style={{ ...MUTED, fontSize: 14 }}>{group.title}</span>
        {toReview ? (
          <Badge tone="changed" style={NUDGE_DOWN}>
            {m["review.proposal.toReview"]()}
          </Badge>
        ) : (
          <Badge tone="new" style={NUDGE_DOWN}>
            {m[proposal.state === "modified" ? "review.state.modified" : "review.state.accepted"]()}
          </Badge>
        )}
      </div>
      {editing ? (
        <ProposalForm
          proposal={proposal}
          busy={busy}
          onCancel={() => setEditing(false)}
          onSave={(draft) => accept(draft)}
          planned={
            <Planned
              label={m["review.proposal.plannedFor"]()}
              note={m["review.proposal.plannedNote"]()}
              choices={versionChoices}
              value={planned}
              onChange={setPlanned}
            />
          }
          m={m}
        />
      ) : (
        <>
          <h1
            style={{
              margin: "15px 0 0",
              fontSize: 30,
              fontWeight: 600,
              letterSpacing: "-0.02em",
              lineHeight: 1.2,
            }}
          >
            {proposal.title}
          </h1>
          {proposal.summary ? (
            <p style={{ ...MUTED, marginBlockStart: 13, fontSize: 17, lineHeight: 1.4 }}>
              {proposal.summary}
            </p>
          ) : null}
          <div style={{ marginBlockStart: 21 }}>
            {canDecide ? (
              <Planned
                label={m["review.proposal.plannedFor"]()}
                note={m["review.proposal.plannedNote"]()}
                choices={versionChoices}
                value={planned}
                onChange={setPlanned}
              />
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 14 }}>
                <span style={MUTED}>{m["review.proposal.plannedFor"]()}</span>
                <strong style={{ fontWeight: 600 }}>{plannedLabel}</strong>
              </div>
            )}
          </div>
          {proposal.criteria ? <Criteria criteria={proposal.criteria} m={m} /> : null}
          {proposal.sheet ? (
            // What the item holds, as its page in its module shows it (KO-1306): rows, then its table.
            <div style={{ marginBlockStart: 21 }}>
              <DeliverableSheet
                label={m["review.proposal.sheet"]({ id: shownId(proposal.id) })}
                rows={proposal.sheet.rows}
                table={
                  proposal.sheet.table
                    ? {
                        ...proposal.sheet.table,
                        title: proposal.sheet.table.title ?? m["review.proposal.sheetTable"](),
                      }
                    : null
                }
              />
            </div>
          ) : null}
        </>
      )}
      {proposal.reason ? (
        <section aria-labelledby="review-why" style={{ ...WHY, marginBlockStart: 18 }}>
          <Icon name="auto_awesome" size={20} style={{ color: "var(--ko-koklo-text)" }} />
          <h2
            id="review-why"
            style={{ margin: 0, fontSize: 15, fontWeight: 600, color: "var(--ko-koklo-text)" }}
          >
            {m["review.proposal.why"]()}
          </h2>
          <p style={{ gridColumn: 2, margin: 0 }}>{proposal.reason}</p>
        </section>
      ) : null}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        tone="danger"
        title={m["review.proposal.dismissTitle"]({
          id: shownId(proposal.id),
          title: proposal.title,
        })}
        description={
          proposal.sheet
            ? m["review.proposal.dismissItem"]({ deliverable })
            : m["review.proposal.dismissText"]()
        }
        confirmLabel={m["review.proposal.dismiss"]()}
        cancelLabel={m["review.proposal.cancel"]()}
        onConfirm={dismiss}
      />
    </div>
  );
}

/** `Prévu pour`: the versions the proposal may enter and "Plus tard", then what accepting does. */
function Planned({
  label,
  note,
  choices,
  value,
  onChange,
}: {
  label: string;
  note: string;
  choices: { value: string; label: string }[];
  value: string;
  onChange(value: string): void;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12, fontSize: 14 }}>
      <span style={MUTED} aria-hidden="true">
        {label}
      </span>
      {/* One pixel higher than the line's text, where the board draws the choice. */}
      <span style={{ display: "inline-flex", position: "relative", insetBlockStart: -1 }}>
        <Segmented
          label={label}
          className="ko-segmented--large"
          options={choices}
          value={value}
          onValueChange={onChange}
        />
      </span>
      <span style={MUTED}>{note}</span>
    </div>
  );
}

/** The criteria, numbered, as the feature sheet shows them. */
function Criteria({ criteria, m }: { criteria: NonNullable<Proposal["criteria"]>; m: Messages }) {
  return (
    <section
      aria-labelledby="review-criteria"
      style={{ display: "grid", gap: 10.5, marginBlockStart: 19 }}
    >
      <h2 id="review-criteria" style={H2}>
        {m["review.proposal.criteria"]()}
      </h2>
      {criteria.length === 0 ? (
        <p style={MUTED}>{m["review.proposal.noCriteria"]()}</p>
      ) : (
        <ol style={{ ...BOX, listStyle: "none", margin: 0, padding: 0 }}>
          {criteria.map((criterion, index) => (
            <li
              key={criterion.id}
              style={index === criteria.length - 1 ? { ...LINE, borderBlockEnd: 0 } : LINE}
            >
              <span style={{ ...NUMBER, flex: "0 0 16px" }}>{criterion.id}</span>
              <span>{criterion.text}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
