import { type ConflictLabels, ConflictList, type ShellConflict } from "@koklo/shell";
import { Button, Icon, Modal, SearchField, Segmented } from "@koklo/ui";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import type { SpecVersion } from "./api.ts";
import type { Messages } from "./labels.ts";
import type { SaveState } from "./record-session.ts";
import { INPUT, MUTED, ROW } from "./styles.ts";

const SAVE_KEYS = {
  saved: "functional.save.saved",
  saving: "functional.save.saving",
  failed: "functional.save.failed",
  conflict: "functional.save.conflict",
  invalid: "functional.save.invalid",
} as const satisfies Record<SaveState, keyof Messages>;

/** Whether what is typed is saved, with a retry when saving failed. */
export function SaveLine({ save, m, onRetry }: { save: SaveState; m: Messages; onRetry(): void }) {
  const urgent = save === "failed" || save === "conflict";
  return (
    <p
      role={urgent ? "alert" : "status"}
      aria-live={urgent ? "assertive" : "polite"}
      style={{ ...MUTED, ...ROW, fontSize: 13, marginInlineStart: "auto" }}
    >
      <span aria-hidden={save === "saving"}>{m[SAVE_KEYS[save]]()}</span>
      {save === "failed" ? (
        <Button size="sm" onClick={onRetry}>
          {m["functional.page.retry"]()}
        </Button>
      ) : null}
    </p>
  );
}

/** The two versions side by side, with the choice. */
export function ConflictPanel({
  title,
  mine,
  theirs,
  m,
  onChoose,
}: {
  title: string;
  mine: string;
  theirs: string;
  m: Messages;
  onChoose(choice: "mine" | "theirs"): void;
}) {
  const conflict: ShellConflict = {
    id: title,
    key: title,
    fields: ["content"],
    ours: { content: mine },
    theirs: { content: theirs },
    theirsSha: "",
  };
  const panel = useRef<HTMLElement>(null);
  useEffect(() => panel.current?.focus(), []);
  const labels: ConflictLabels = {
    ours: m["functional.conflict.mine"](),
    theirs: m["functional.conflict.theirs"](),
    keepOurs: m["functional.conflict.keepMine"](),
    keepTheirs: m["functional.conflict.keepTheirs"](),
    field: m["functional.conflict.field"](),
    fields: { content: m["functional.conflict.field"]() },
  };
  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-label={m["functional.conflict.title"]()}
      style={{ display: "grid", gap: 12 }}
    >
      <p role="alert" style={{ margin: 0 }}>
        <strong>{m["functional.conflict.title"]()}</strong> {m["functional.conflict.help"]()}
      </p>
      <ConflictList
        conflicts={[conflict]}
        labels={labels}
        onResolve={(_, choice) => onChoose(choice === "ours" ? "mine" : "theirs")}
      />
    </section>
  );
}

/** "Planned for": the project's unsigned versions, then all. */
export function VersionFilter({
  versions,
  value,
  onChange,
  m,
}: {
  versions: readonly SpecVersion[];
  value: string;
  onChange(value: string): void;
  m: Messages;
}) {
  const label = m["functional.version.filter"]();
  return (
    <div style={ROW}>
      <span aria-hidden="true" style={{ ...MUTED, fontSize: 14 }}>
        {label}
      </span>
      <Segmented
        className="ko-segmented--large"
        label={label}
        value={value}
        onValueChange={onChange}
        options={[
          ...versions
            .filter((version) => !version.signed)
            .map((version) => ({ value: version.number, label: `v${version.number}` })),
          { value: "all", label: m["functional.version.all"]() },
        ]}
      />
    </div>
  );
}

/** A small form in a dialog: a title and one line under it (a new group, a new feature). */
export function CreateDialog({
  open,
  onOpenChange,
  title,
  lineLabel,
  create,
  m,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  lineLabel: string;
  /** Rejects when nothing was created: the dialog stays, with what was typed. */
  create(title: string, line: string): Promise<void>;
  m: Messages;
}) {
  const [name, setName] = useState("");
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const nameId = useId();
  const lineId = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setName("");
    setLine("");
    setFailed(false);
  }, [open]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setFailed(false);
    create(name, line)
      .then(
        () => onOpenChange(false),
        () => setFailed(true),
      )
      .finally(() => setBusy(false));
  };
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      glyph="checklist"
      closeLabel={m["functional.form.close"]()}
      initialFocus={input}
    >
      <form onSubmit={submit} style={{ display: "grid", gap: 8, padding: "0 24px 24px" }}>
        <label htmlFor={nameId}>{m["functional.form.title"]()}</label>
        <input
          ref={input}
          id={nameId}
          required
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
          style={INPUT}
        />
        <label htmlFor={lineId}>{lineLabel}</label>
        <input
          id={lineId}
          maxLength={500}
          value={line}
          onChange={(event) => setLine(event.target.value)}
          style={INPUT}
        />
        {failed ? <p role="alert">{m["functional.page.actionFailed"]()}</p> : null}
        <div style={{ ...ROW, justifyContent: "flex-end", marginBlockStart: 8 }}>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            {m["functional.form.cancel"]()}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            {m["functional.form.create"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** "Rechercher une fonctionnalité" in the window's header; "/" focuses it (KO-406). */
export function FeatureSearch({
  value,
  onChange,
  focusOnMount,
  m,
}: {
  value: string;
  onChange(value: string): void;
  focusOnMount: boolean;
  m: Messages;
}) {
  return (
    <SearchField
      value={value}
      onChange={(next) => onChange(next.slice(0, 200))}
      focusOnMount={focusOnMount}
      label={m["functional.search.label"]()}
      placeholder={m["functional.search.label"]()}
      clearLabel={m["functional.search.clear"]()}
    />
  );
}

/** The last column of a list: the row opens. */
export const chevronColumn = <Row,>(m: Messages) => ({
  id: "open",
  header: <span className="ko-visually-hidden">{m["functional.group.colOpen"]()}</span>,
  width: "50px",
  cell: (_: Row) => (
    <Icon name="chevron_right" size={20} directional className="ko-table__chevron" />
  ),
});
