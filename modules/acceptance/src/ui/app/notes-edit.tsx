import { useModuleHost } from "@koklo/shell";
import { Button } from "@koklo/ui";
import { type CSSProperties, Fragment, useId, useState } from "react";
import { NOTE_LINE_MAX } from "../../domain/notes.ts";
import type { NotesRead } from "../../operations/notes.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { NOTES_CARD, ROW_TEXT, ROW_TITLE, ruled } from "./notes-styles.ts";
import { ERROR, INPUT } from "./styles.ts";

/** What comes next is one sentence, longer than a group's (the operation's `LATER_MAX`). */
const LATER_MAX = 400;

const AREA: CSSProperties = {
  ...INPUT,
  inlineSize: "100%",
  boxSizing: "border-box",
  minBlockSize: 64,
  resize: "vertical",
  font: "inherit",
};
const ACTIONS: CSSProperties = { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10 };

type Notes = NonNullable<NotesRead["notes"]>;

/**
 * Editing the notes by hand (`Modifier`, KO-1008): each group's sentence and `Pour la suite` in a box, `Enregistrer`,
 * `Annuler`, and `Réécrire avec Koklo`, which replaces them with Koklo's new words.
 */
export function NotesEditor({
  notes,
  writing,
  onRewrite,
  onDone,
  onCancel,
  m,
}: {
  notes: Notes;
  writing: boolean;
  onRewrite(): void;
  onDone(): void;
  onCancel(): void;
  m: Messages;
}) {
  const { projectId, call, proposalErrorText } = useModuleHost();
  const id = useId();
  const [lines, setLines] = useState(() =>
    Object.fromEntries(notes.lines.map((line) => [line.group, line.text])),
  );
  const [later, setLater] = useState(notes.later ?? "");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const empty = notes.lines.some((line) => !(lines[line.group] ?? "").trim());
  const save = () => {
    setSaving(true);
    setFailure(null);
    call("acceptance.editNotes", {
      projectId,
      lines: notes.lines.map((line) => ({ group: line.group, text: lines[line.group] ?? "" })),
      later: later.trim() || null,
    }).then(
      () => {
        setSaving(false);
        onDone();
      },
      (error: unknown) => {
        setSaving(false);
        setFailure(proposalErrorText(error) ?? m["acceptance.notes.saveFailed"]());
      },
    );
  };
  const rows = [
    ...notes.lines.map((line) => ({
      key: line.group,
      title: line.title,
      value: lines[line.group] ?? "",
      max: NOTE_LINE_MAX,
      set: (text: string) => setLines((before) => ({ ...before, [line.group]: text })),
    })),
    {
      key: "later",
      title: m["acceptance.notes.later"](),
      value: later,
      max: LATER_MAX,
      set: setLater,
    },
  ];
  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div style={NOTES_CARD}>
        {rows.map((row, index) => (
          <Fragment key={row.key}>
            <label htmlFor={`${id}-${row.key}`} style={ruled(ROW_TITLE, index)}>
              {row.title}
            </label>
            <div style={ruled(ROW_TEXT, index)}>
              <textarea
                id={`${id}-${row.key}`}
                style={AREA}
                value={row.value}
                maxLength={row.max}
                onChange={(event) => row.set(event.target.value)}
              />
            </div>
          </Fragment>
        ))}
      </div>
      {failure ? (
        <p role="alert" style={ERROR}>
          {failure}
        </p>
      ) : null}
      <div style={ACTIONS}>
        <Button type="submit" variant="primary" disabled={saving || writing || empty}>
          {m["acceptance.notes.save"]()}
        </Button>
        <Button onClick={onCancel} disabled={saving}>
          {m["acceptance.notes.cancel"]()}
        </Button>
        <span style={{ flex: 1 }} />
        <Button icon="auto_awesome" onClick={onRewrite} disabled={saving || writing}>
          {writing ? m["acceptance.notes.rewriting"]() : m["acceptance.notes.rewrite"]()}
        </Button>
      </div>
    </form>
  );
}
