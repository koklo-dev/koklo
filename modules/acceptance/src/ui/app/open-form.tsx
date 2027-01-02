import { useModuleHost } from "@koklo/shell";
import { Button, ConfirmDialog } from "@koklo/ui";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { COMMIT_PATTERN, REPOSITORY_PATTERN } from "../../domain/proposal.ts";
import type { ProposalRead } from "../../operations/read-proposal.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { ERROR, FIELD, INPUT, LABEL, LEAD, SECTION_TITLE } from "./styles.ts";

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return (
    <div style={FIELD}>
      <label htmlFor={id} style={LABEL}>
        {label}
      </label>
      {children}
    </div>
  );
}

/** An address the API takes: http or https. */
const isAddress = (value: string) => {
  try {
    return /^https?:$/.test(new URL(value.trim()).protocol);
  } catch {
    return false;
  }
};

/**
 * The test version and what the campaign is tried on (KO-1002): the environment's name and address (from the Technical
 * deliverable, else typed), the note the client reads on it, the end date (a week by default), the repository and the
 * commit (the latest run on the test environment once KO-1003 reports one, else typed), then `Ouvrir la campagne R-1`,
 * which asks first: it tells the client and cannot be taken back.
 */
export function OpenForm({
  version,
  data,
  client,
  onOpened,
  m,
}: {
  version: string;
  data: ProposalRead;
  client: string;
  onOpened(): void;
  m: Messages;
}) {
  const { projectId, call, changed, proposalErrorText } = useModuleHost();
  const ids = {
    name: useId(),
    url: useId(),
    note: useId(),
    endsOn: useId(),
    repository: useId(),
    commit: useId(),
  };
  const defaults = data.defaults;
  const [name, setName] = useState(defaults.environment?.name ?? "");
  const [url, setUrl] = useState(defaults.environment?.url ?? "");
  const [note, setNote] = useState(m["acceptance.open.noteDefault"]());
  const [endsOn, setEndsOn] = useState(defaults.endsOn);
  const [repository, setRepository] = useState(defaults.repository ?? "");
  const [commit, setCommit] = useState(defaults.commit ?? "");
  const [confirming, setConfirming] = useState(false);
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const valid =
    name.trim().length > 0 &&
    isAddress(url) &&
    REPOSITORY_PATTERN.test(repository.trim()) &&
    COMMIT_PATTERN.test(commit.trim()) &&
    endsOn >= defaults.startsOn;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) {
      setFailure(m["acceptance.open.invalid"]());
      return;
    }
    setFailure(null);
    setConfirming(true);
  };
  const open = () => {
    setConfirming(false);
    setOpening(true);
    call("acceptance.open", {
      projectId,
      versionId: version,
      environment: { name: name.trim(), url: url.trim(), note: note.trim() },
      repository: repository.trim(),
      commit: commit.trim(),
      endsOn,
    }).then(
      () => {
        setOpening(false);
        changed?.();
        onOpened();
      },
      (error: unknown) => {
        setOpening(false);
        setFailure(proposalErrorText(error) ?? m["acceptance.open.failed"]());
      },
    );
  };

  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <h2 style={SECTION_TITLE}>{m["acceptance.open.section"]()}</h2>
      {defaults.environment ? null : <p style={LEAD}>{m["acceptance.open.noEnvironment"]()}</p>}
      <div
        style={{
          display: "grid",
          gap: 14,
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
        }}
      >
        <Field label={m["acceptance.open.environment"]()} id={ids.name}>
          <input
            id={ids.name}
            style={INPUT}
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label={m["acceptance.open.url"]()} id={ids.url}>
          <input
            id={ids.url}
            style={INPUT}
            type="url"
            maxLength={300}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
        </Field>
      </div>
      <Field label={m["acceptance.open.note"]({ client })} id={ids.note}>
        <input
          id={ids.note}
          style={INPUT}
          maxLength={300}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      <div
        style={{
          display: "grid",
          gap: 14,
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
        }}
      >
        <Field label={m["acceptance.open.endsOn"]()} id={ids.endsOn}>
          <input
            id={ids.endsOn}
            style={INPUT}
            type="date"
            min={defaults.startsOn}
            value={endsOn}
            onChange={(event) => setEndsOn(event.target.value)}
          />
        </Field>
        <Field label={m["acceptance.open.repository"]()} id={ids.repository}>
          <input
            id={ids.repository}
            style={INPUT}
            maxLength={201}
            value={repository}
            onChange={(event) => setRepository(event.target.value)}
          />
        </Field>
        <Field label={m["acceptance.open.commit"]()} id={ids.commit}>
          <input
            id={ids.commit}
            style={{ ...INPUT, fontFamily: "var(--ko-font-mono, monospace)" }}
            maxLength={40}
            aria-describedby={`${ids.commit}-hint`}
            value={commit}
            onChange={(event) => setCommit(event.target.value)}
          />
          <span id={`${ids.commit}-hint`} style={{ ...LEAD, fontSize: 13 }}>
            {m["acceptance.open.commitHint"]()}
          </span>
        </Field>
      </div>
      {failure ? (
        <p role="alert" style={ERROR}>
          {failure}
        </p>
      ) : null}
      <div>
        <Button type="submit" variant="primary" disabled={opening}>
          {m["acceptance.open.submit"]({ key: data.nextKey })}
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={m["acceptance.open.confirmTitle"]({ key: data.nextKey })}
        description={m["acceptance.open.confirmLead"]({ version, client })}
        confirmLabel={m["acceptance.open.confirm"]({ client })}
        cancelLabel={m["acceptance.trialForm.cancel"]()}
        onConfirm={open}
      />
    </form>
  );
}
