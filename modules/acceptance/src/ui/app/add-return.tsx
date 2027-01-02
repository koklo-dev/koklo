import { useModuleHost } from "@koklo/shell";
import { Button, Modal } from "@koklo/ui";
import { type FormEvent, useId, useState } from "react";
import { RETURN_TITLE_MAX } from "../../domain/classes.ts";
import { WORDS_MAX } from "../../domain/returns.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { ERROR, FIELD, INPUT, LABEL } from "./styles.ts";

/**
 * `Ajouter un retour` (KO-1007): what a member of the team found while reviewing, its words and its group. It waits to be
 * classified. A refusal says why and keeps what was typed.
 */
export function AddReturnDialog({
  version,
  groups,
  onClose,
  onSaved,
  m,
}: {
  version: string;
  groups: readonly { readonly id: string; readonly title: string }[];
  onClose(): void;
  onSaved(): void;
  m: Messages;
}) {
  const { projectId, call, proposalErrorText } = useModuleHost();
  const ids = { title: useId(), words: useId(), group: useId() };
  const [title, setTitle] = useState("");
  const [words, setWords] = useState("");
  const [group, setGroup] = useState(groups[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFailure(null);
    call("acceptance.addReturn", {
      projectId,
      versionId: version,
      title: title.trim(),
      words: words.trim(),
      group,
    }).then(
      () => {
        setSaving(false);
        onSaved();
      },
      (error: unknown) => {
        setSaving(false);
        setFailure(proposalErrorText(error) ?? m["acceptance.addReturn.failed"]());
      },
    );
  };
  return (
    <Modal
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={m["acceptance.addReturn.title"]()}
      closeLabel={m["acceptance.addReturn.cancel"]()}
      width={560}
    >
      <form
        onSubmit={submit}
        style={{ display: "flex", flexDirection: "column", gap: 14, marginBlockStart: 16 }}
      >
        <div style={FIELD}>
          <label htmlFor={ids.title} style={LABEL}>
            {m["acceptance.addReturn.name"]()}
          </label>
          <input
            id={ids.title}
            style={INPUT}
            maxLength={RETURN_TITLE_MAX}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div style={FIELD}>
          <label htmlFor={ids.words} style={LABEL}>
            {m["acceptance.addReturn.words"]()}
          </label>
          <textarea
            id={ids.words}
            style={INPUT}
            rows={4}
            maxLength={WORDS_MAX}
            value={words}
            onChange={(event) => setWords(event.target.value)}
          />
        </div>
        <div style={FIELD}>
          <label htmlFor={ids.group} style={LABEL}>
            {m["acceptance.addReturn.group"]()}
          </label>
          <select
            id={ids.group}
            style={INPUT}
            value={group}
            onChange={(event) => setGroup(event.target.value)}
          >
            {groups.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
        </div>
        {failure ? (
          <p role="alert" style={ERROR}>
            {failure}
          </p>
        ) : null}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button type="button" onClick={onClose}>
            {m["acceptance.addReturn.cancel"]()}
          </Button>
          <Button type="submit" variant="primary" disabled={saving || title.trim() === ""}>
            {m["acceptance.addReturn.save"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
