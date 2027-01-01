import type { ReviewProposal } from "@koklo/kit";
import { Button, IconButton } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useId, useRef, useState } from "react";
import type { Messages } from "./labels.ts";
import { BOX, H2, MUTED, NUMBER } from "./styles.ts";

type Proposal = ReviewProposal["proposal"];
type Criterion = { readonly id: string; readonly text: string };

/** What "Modifier" sends with the acceptance: the proposal's title, summary and whole list of criteria. */
export interface Draft {
  readonly title: string;
  readonly summary: string;
  /** Left out for an item without criteria (an engine deliverable's, KO-1302). */
  readonly criteria?: readonly { readonly id?: string; readonly text: string }[];
}

const FIELD: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  margin: 0,
  padding: "6px 10px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  resize: "none",
};
const LINE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  boxSizing: "border-box",
  padding: "8px 12px 8px 18px",
  borderBlockEnd: "1px solid var(--ko-border)",
  fontSize: 15,
};
const LABEL: CSSProperties = { ...MUTED, fontSize: 14 };

const highest = (criteria: readonly Criterion[]) =>
  criteria.reduce((max, item) => Math.max(max, Number(item.id.slice(1)) || 0), 0);

/**
 * "Modifier" on a proposal's page: the feature's form, as the Functional sheet edits it (KO-403), inside the Review.
 * Its title, summary and criteria (one sentence each, numbered as they come); saving accepts the proposal as modified.
 */
export function ProposalForm({
  proposal,
  busy,
  planned,
  onSave,
  onCancel,
  m,
}: {
  proposal: Proposal;
  busy: boolean;
  /** `Prévu pour`, which the form keeps where the page shows it. */
  planned: ReactNode;
  onSave(draft: Draft): void;
  onCancel(): void;
  m: Messages;
}) {
  const [title, setTitle] = useState(proposal.title);
  const [summary, setSummary] = useState(proposal.summary);
  // An engine deliverable's item has no criteria (KO-1302): the form then changes its title and summary only.
  const known = proposal.criteria;
  const [criteria, setCriteria] = useState<Criterion[]>([...(known ?? [])]);
  const [adding, setAdding] = useState("");
  const [tried, setTried] = useState(false);
  // Numbers only go up, even for a criterion removed and added again before the save.
  const mark = useRef(Math.max(proposal.nextCriterion ?? 1, highest(known ?? []) + 1));
  mark.current = Math.max(mark.current, highest(criteria) + 1);
  const nextId = `C${mark.current}`;
  const ids = { title: useId(), summary: useId(), add: useId(), heading: useId() };
  const valid = title.trim() !== "" && criteria.every((item) => item.text.trim() !== "");
  const append = () => {
    const text = adding.trim();
    if (!text) return;
    setCriteria([...criteria, { id: nextId, text }]);
    setAdding("");
  };
  const save = () => {
    setTried(true);
    if (!valid) return;
    const pending = adding.trim();
    const all = pending ? [...criteria, { id: nextId, text: pending }] : criteria;
    onSave({
      title: title.trim(),
      summary: summary.trim(),
      // A criterion the proposal did not have goes without its number: the module gives it the next one.
      ...(known
        ? {
            criteria: all.map((item) =>
              known.some((criterion) => criterion.id === item.id) ? item : { text: item.text },
            ),
          }
        : {}),
    });
  };
  return (
    <form
      style={{ display: "grid", gap: 18, marginBlockStart: 18 }}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !busy) onCancel();
      }}
    >
      <div style={{ display: "grid", gap: 6 }}>
        <label htmlFor={ids.title} style={LABEL}>
          {m["review.form.title"]()}
        </label>
        <input
          id={ids.title}
          value={title}
          maxLength={200}
          required
          readOnly={busy}
          onChange={(event) => setTitle(event.target.value)}
          style={{ ...FIELD, fontSize: 22, fontWeight: 600 }}
          // biome-ignore lint/a11y/noAutofocus: the person asked to modify: the title is where they start.
          autoFocus
        />
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        <label htmlFor={ids.summary} style={LABEL}>
          {m["review.form.summary"]()}
        </label>
        <input
          id={ids.summary}
          value={summary}
          maxLength={500}
          readOnly={busy}
          onChange={(event) => setSummary(event.target.value)}
          style={{ ...FIELD, fontSize: 16 }}
        />
      </div>
      {planned}
      {known ? (
        <section aria-labelledby={ids.heading} style={{ display: "grid", gap: 12 }}>
          <h2 id={ids.heading} style={H2}>
            {m["review.proposal.criteria"]()}
          </h2>
          <div style={BOX}>
            <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {criteria.map((criterion) => (
                <li key={criterion.id} style={LINE}>
                  <span style={{ ...NUMBER, flex: "0 0 22px" }}>{criterion.id}</span>
                  <input
                    aria-label={m["review.form.criterion"]({ id: criterion.id })}
                    value={criterion.text}
                    maxLength={1000}
                    readOnly={busy}
                    onChange={(event) =>
                      setCriteria(
                        criteria.map((item) =>
                          item.id === criterion.id ? { ...item, text: event.target.value } : item,
                        ),
                      )
                    }
                    style={FIELD}
                  />
                  <IconButton
                    size="sm"
                    icon="close"
                    label={m["review.form.removeCriterion"]({ id: criterion.id })}
                    disabled={busy}
                    onClick={() => setCriteria(criteria.filter((item) => item.id !== criterion.id))}
                  />
                </li>
              ))}
            </ol>
            <div style={{ ...LINE, borderBlockEnd: 0 }}>
              <span style={{ ...NUMBER, flex: "0 0 22px" }} aria-hidden="true">
                {nextId}
              </span>
              <label htmlFor={ids.add} className="ko-visually-hidden">
                {m["review.form.newCriterion"]()}
              </label>
              <input
                id={ids.add}
                value={adding}
                maxLength={1000}
                placeholder={m["review.form.newCriterion"]()}
                readOnly={busy}
                onChange={(event) => setAdding(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  append();
                }}
                style={FIELD}
              />
              <IconButton
                size="sm"
                icon="add"
                label={m["review.form.addCriterion"]()}
                disabled={busy || !adding.trim()}
                onClick={append}
              />
            </div>
          </div>
        </section>
      ) : null}
      {tried && !valid ? (
        <p role="alert" style={{ margin: 0 }}>
          {m["review.form.invalid"]()}
        </p>
      ) : null}
      <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
        <Button variant="quiet" disabled={busy} onClick={onCancel}>
          {m["review.form.cancel"]()}
        </Button>
        <Button type="submit" variant="primary" icon="check" disabled={busy}>
          {m["review.form.save"]()}
        </Button>
      </div>
    </form>
  );
}
