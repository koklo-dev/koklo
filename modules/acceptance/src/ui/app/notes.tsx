import { useModuleHost } from "@koklo/shell";
import { Button, Skeleton, SkeletonList } from "@koklo/ui";
import { type CSSProperties, Fragment, useEffect, useRef, useState } from "react";
import type { NotesRead } from "../../operations/notes.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { NotesEditor } from "./notes-edit.tsx";
import { NOTES_CARD, ROW_TEXT, ROW_TITLE, ruled } from "./notes-styles.ts";
import { usePageRead } from "./read.ts";
import { ALERT, CENTER, ERROR, H1, LEAD, NOTICE_TITLE } from "./styles.ts";

/** The board stops the notes at 880 px. */
const WIDTH = 880;

const COLUMN: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 18,
  maxInlineSize: WIDTH,
};
const HEAD_ROW: CSSProperties = { display: "flex", alignItems: "center", gap: 14 };
const TITLES: CSSProperties = { display: "flex", flexDirection: "column", gap: 2, flex: 1 };
const FOOT: CSSProperties = { margin: "-2px 0 0", fontSize: 14, color: "var(--ko-muted)" };

/** The lead: who wrote the notes and for whom (`Écrites par Koklo, sans jargon, pour Marie et l’équipe du salon`). */
function leadOf(m: Messages, data: NotesRead): string {
  const notes = data.notes;
  if (notes?.writtenBy === "team") {
    const name = notes.editedBy?.trim().split(/\s+/)[0];
    return name ? m["acceptance.notes.reviewedBy"]({ name }) : m["acceptance.notes.reviewed"]();
  }
  const audience =
    notes?.audience ??
    (data.client
      ? m["acceptance.notes.audience"]({ client: data.client })
      : m["acceptance.notes.audienceNobody"]());
  return notes?.writtenBy === "rules"
    ? m["acceptance.notes.byRules"]({ audience })
    : m["acceptance.notes.byKoklo"]({ audience });
}

/**
 * The release notes (board FinRecetteNotes, KO-1008): `Notes de version 0.1.0`, who wrote them, `Modifier`, one row per
 * group and `Pour la suite`, then where they go. Koklo writes them the first time the page opens (skeleton rows
 * meanwhile); `Modifier` edits them by hand, and asks Koklo to rewrite them.
 */
export function NotesPage({ version, m }: { version: string; m: Messages }) {
  const { projectId, call, proposalErrorText } = useModuleHost();
  const { state, reload } = usePageRead<NotesRead>("acceptance.notes", {});
  const asked = useRef(false);
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const data = state.kind === "read" ? state.data : null;
  const write = (rewrite: boolean) => {
    setWriting(true);
    setFailure(null);
    call("acceptance.writeNotes", { projectId, ...(rewrite ? { rewrite: true } : {}) }).then(
      () => {
        setWriting(false);
        setEditing(false);
        reload();
      },
      (error: unknown) => {
        setWriting(false);
        setFailure(proposalErrorText(error) ?? m["acceptance.notes.writeFailed"]());
      },
    );
  };
  useEffect(() => {
    if (!data || data.notes || !data.canEdit || asked.current) return;
    asked.current = true;
    write(false);
  });
  if (state.kind === "loading") return <SkeletonList label={m["acceptance.load.loading"]()} />;
  if (state.kind === "failed" || !data) {
    return (
      <div role="alert" style={ALERT}>
        <span>{m["acceptance.notes.failed"]()}</span>
        <Button onClick={reload}>{m["acceptance.load.retry"]()}</Button>
      </div>
    );
  }
  const notes = data.notes;
  if (!notes && !data.canEdit && !writing) {
    return (
      <div style={{ ...CENTER, minBlockSize: 240 }}>
        <h1 style={NOTICE_TITLE}>{m["acceptance.notes.none"]()}</h1>
        <p style={LEAD}>{m["acceptance.notes.noneLead"]()}</p>
      </div>
    );
  }
  return (
    <div style={COLUMN}>
      <div style={HEAD_ROW}>
        <div style={TITLES}>
          <h1 style={H1}>{m["acceptance.notes.title"]({ version })}</h1>
          <p style={LEAD}>{notes ? leadOf(m, data) : m["acceptance.notes.writing"]()}</p>
        </div>
        {notes && data.canEdit && !editing ? (
          // The board draws this action lighter than the app's primary buttons.
          <Button icon="edit" style={{ fontWeight: 500 }} onClick={() => setEditing(true)}>
            {m["acceptance.notes.edit"]()}
          </Button>
        ) : null}
      </div>
      {failure ? (
        <p role="alert" style={ERROR}>
          {failure}
        </p>
      ) : null}
      {!notes || (writing && !editing) ? (
        <div aria-busy="true" style={NOTES_CARD}>
          {[0, 1, 2, 3].map((index) => (
            <Fragment key={index}>
              <div style={ruled(ROW_TITLE, index)}>
                <Skeleton width="120px" height={16} />
              </div>
              <div style={ruled(ROW_TEXT, index)}>
                <Skeleton width="80%" height={16} />
              </div>
            </Fragment>
          ))}
        </div>
      ) : editing ? (
        <NotesEditor
          notes={notes}
          writing={writing}
          onRewrite={() => write(true)}
          onDone={() => {
            setEditing(false);
            reload();
          }}
          onCancel={() => setEditing(false)}
          m={m}
        />
      ) : (
        <dl style={NOTES_CARD}>
          {notes.lines.map((line, index) => (
            <Fragment key={line.group}>
              <dt style={ruled(ROW_TITLE, index)}>{line.title}</dt>
              <dd style={ruled(ROW_TEXT, index)}>{line.text}</dd>
            </Fragment>
          ))}
          {notes.later ? (
            <>
              <dt style={ruled(ROW_TITLE, notes.lines.length)}>{m["acceptance.notes.later"]()}</dt>
              <dd style={ruled(ROW_TEXT, notes.lines.length)}>{notes.later}</dd>
            </>
          ) : null}
        </dl>
      )}
      <p style={FOOT}>{m["acceptance.notes.foot"]()}</p>
    </div>
  );
}
