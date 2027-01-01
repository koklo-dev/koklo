import type { DeliverableSummaryRead } from "@koklo/kit";
import {
  Button,
  DeliverableSummaryCards,
  EmptyState,
  Icon,
  SkeletonList,
  useFormat,
} from "@koklo/ui";
import { type CSSProperties, useState } from "react";
import type { ModuleHost } from "../module-host.tsx";
import { type Call, Failed, type Words } from "./pages.tsx";
import { useRead } from "./use-read.ts";

/** What the team writes of a summary: its lead and its points. */
interface Draft {
  lead: string;
  points: { title: string; text: string }[];
}

const MAX_POINTS = 6;

const INPUT: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  minBlockSize: 40,
  padding: "8px 12px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
};
const LABEL: CSSProperties = { display: "grid", gap: 6, fontSize: 14, fontWeight: 600 };
const BANNER: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  padding: "14px 18px",
  borderRadius: 16,
  background: "var(--ko-sunken)",
  fontSize: 15,
};
const LINE: CSSProperties = { margin: 0, fontSize: 14, color: "var(--ko-muted)" };

/**
 * The section the client reads (`summary`, KO-1307; board engine `Résumé pour Marie`): the plain-language summary Koklo
 * wrote, as cards, who wrote it and when, and where the client reads it, for information. Whoever may write changes it
 * by hand (`<module>.updateSummary`) or asks Koklo to write it again (`Réécrire le résumé`, `<module>.writeSummary`).
 * Drawn by the window for every deliverable whose module does not draw its own `summary`.
 */
export function SummarySection({
  host,
  call,
  words,
  clientPlace,
}: {
  host: ModuleHost;
  call: Call;
  words: Words;
  /** Where the client reads it (`Votre projet › Vos données`), in her words. */
  clientPlace: string;
}) {
  const { m, app } = words;
  const format = useFormat();
  const read = useRead(host, "summary", () => call<DeliverableSummaryRead>("summary"));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<"writing" | "saving" | null>(null);
  const [said, setSaid] = useState<{ text: string; refused: boolean } | null>(null);
  const data = read.value;

  if (!data) {
    return read.error ? (
      <Failed words={words} onRetry={read.reload} />
    ) : (
      <SkeletonList label={m["shell.deliverable.loading"]({ app })} />
    );
  }
  const client = data.client ?? m["shell.deliverable.summaryClient"]();
  const write = () => {
    setBusy("writing");
    setSaid(null);
    call("writeSummary")
      .then(
        () => {
          setSaid({ text: m["shell.deliverable.summaryWritten"](), refused: false });
          read.reload();
        },
        (error: unknown) =>
          setSaid({
            text: host.proposalErrorText(error) ?? m["shell.deliverable.summaryFailed"](),
            refused: true,
          }),
      )
      .finally(() => setBusy(null));
  };
  const save = (next: Draft) => {
    setBusy("saving");
    setSaid(null);
    call("updateSummary", {
      lead: next.lead,
      points: next.points,
      baseVersion: data.summary?.version ?? null,
    })
      .then(
        () => {
          setDraft(null);
          setSaid({ text: m["shell.deliverable.summarySaved"](), refused: false });
          read.reload();
        },
        (error: unknown) =>
          setSaid({
            text: host.proposalErrorText(error) ?? m["shell.deliverable.settleFailed"](),
            refused: true,
          }),
      )
      .finally(() => setBusy(null));
  };
  const status = said ? (
    <p role={said.refused ? "alert" : "status"} style={{ margin: 0, fontSize: 15 }}>
      {said.text}
    </p>
  ) : null;
  const writing = busy === "writing";
  const rewrite =
    data.canWrite && data.hasContent ? (
      <Button
        size="sm"
        variant="koklo"
        icon="auto_awesome"
        disabled={busy !== null}
        aria-busy={writing || undefined}
        onClick={write}
      >
        {writing
          ? m["shell.deliverable.summaryWriting"]()
          : data.summary
            ? m["shell.deliverable.summaryRewrite"]()
            : m["shell.deliverable.summaryWrite"]()}
      </Button>
    ) : null;

  if (draft) {
    return (
      <>
        {status}
        <SummaryForm
          draft={draft}
          words={words}
          saving={busy === "saving"}
          onChange={setDraft}
          onCancel={() => setDraft(null)}
          onSave={save}
        />
      </>
    );
  }
  if (!data.summary) {
    return (
      <>
        {status}
        <EmptyState
          title={m["shell.deliverable.summaryEmpty"]()}
          description={
            data.hasContent
              ? m["shell.deliverable.summaryEmptyHint"]({ app })
              : m["shell.deliverable.summaryNothing"]({ app })
          }
          actions={
            data.canWrite && data.hasContent ? (
              <>
                {rewrite}
                <Button
                  size="sm"
                  icon="edit"
                  disabled={busy !== null}
                  onClick={() => setDraft({ lead: "", points: [{ title: "", text: "" }] })}
                >
                  {m["shell.deliverable.writeByHand"]()}
                </Button>
              </>
            ) : null
          }
        />
      </>
    );
  }
  const summary = data.summary;
  const when = summary.at ? format.date(summary.at, { day: "numeric", month: "short" }) : "";
  return (
    <>
      {status}
      <p style={{ margin: 0, fontSize: 17, lineHeight: 1.5 }}>{summary.lead}</p>
      <DeliverableSummaryCards
        label={m["shell.deliverable.summaryPoints"]()}
        points={summary.points}
      />
      <div style={BANNER}>
        <Icon name="visibility" size={22} style={{ color: "var(--ko-muted)" }} />
        <span style={{ flex: 1 }}>
          {data.shown
            ? m["shell.deliverable.summaryShown"]({ client, place: clientPlace })
            : m["shell.deliverable.summaryNotShown"]({ client, place: clientPlace, app })}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <p style={{ ...LINE, flex: 1 }}>
          {summary.byKoklo
            ? m["shell.deliverable.summaryByKoklo"]({ date: when })
            : m["shell.deliverable.summaryByTeam"]({ name: summary.writtenBy, date: when })}
        </p>
        {data.canWrite ? (
          <Button
            size="sm"
            icon="edit"
            disabled={busy !== null}
            onClick={() =>
              setDraft({
                lead: summary.lead,
                points: summary.points.map((point) => ({ ...point })),
              })
            }
          >
            {m["shell.deliverable.edit"]()}
          </Button>
        ) : null}
        {rewrite}
      </div>
    </>
  );
}

/** The team's form: the lead, then 1 to 6 points, each with its title and its text. */
function SummaryForm({
  draft,
  words,
  saving,
  onChange,
  onCancel,
  onSave,
}: {
  draft: Draft;
  words: Words;
  saving: boolean;
  onChange(draft: Draft): void;
  onCancel(): void;
  onSave(draft: Draft): void;
}) {
  const { m } = words;
  const setPoint = (index: number, change: Partial<Draft["points"][number]>) =>
    onChange({
      ...draft,
      points: draft.points.map((point, at) => (at === index ? { ...point, ...change } : point)),
    });
  const complete =
    draft.lead.trim() !== "" &&
    draft.points.length > 0 &&
    draft.points.every((point) => point.title.trim() !== "" && point.text.trim() !== "");
  return (
    <form
      style={{ display: "grid", gap: 16, maxInlineSize: 880 }}
      onSubmit={(event) => {
        event.preventDefault();
        if (complete) onSave(draft);
      }}
    >
      <label style={LABEL}>
        {m["shell.deliverable.summaryLead"]()}
        <input
          style={INPUT}
          value={draft.lead}
          maxLength={600}
          onChange={(event) => onChange({ ...draft, lead: event.target.value })}
        />
      </label>
      {draft.points.map((point, index) => (
        <fieldset
          // biome-ignore lint/suspicious/noArrayIndexKey: points are positional while edited.
          key={index}
          style={{ display: "grid", gap: 8, margin: 0, padding: 0, border: 0 }}
        >
          <legend style={{ fontSize: 14, fontWeight: 600, marginBlockEnd: 6 }}>
            {m["shell.deliverable.summaryPoint"]({ index: index + 1 })}
          </legend>
          <div
            style={{ display: "grid", gridTemplateColumns: "minmax(160px, 1fr) 2fr auto", gap: 8 }}
          >
            <input
              aria-label={m["shell.deliverable.summaryPointTitle"]({ index: index + 1 })}
              style={INPUT}
              value={point.title}
              maxLength={120}
              onChange={(event) => setPoint(index, { title: event.target.value })}
            />
            <input
              aria-label={m["shell.deliverable.summaryPointText"]({ index: index + 1 })}
              style={INPUT}
              value={point.text}
              maxLength={600}
              onChange={(event) => setPoint(index, { text: event.target.value })}
            />
            <Button
              size="sm"
              variant="quiet"
              icon="close"
              disabled={draft.points.length === 1}
              aria-label={m["shell.deliverable.summaryRemovePoint"]({ index: index + 1 })}
              onClick={() =>
                onChange({ ...draft, points: draft.points.filter((_, at) => at !== index) })
              }
            >
              {m["shell.deliverable.summaryRemove"]()}
            </Button>
          </div>
        </fieldset>
      ))}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Button
          size="sm"
          icon="add"
          disabled={draft.points.length >= MAX_POINTS}
          onClick={() => onChange({ ...draft, points: [...draft.points, { title: "", text: "" }] })}
        >
          {m["shell.deliverable.summaryAddPoint"]()}
        </Button>
        <span style={{ flex: 1 }} />
        <Button size="sm" variant="quiet" onClick={onCancel}>
          {m["shell.deliverable.summaryCancel"]()}
        </Button>
        <Button
          size="sm"
          variant="primary"
          type="submit"
          disabled={!complete || saving}
          aria-busy={saving || undefined}
        >
          {m["shell.deliverable.summarySave"]()}
        </Button>
      </div>
    </form>
  );
}
