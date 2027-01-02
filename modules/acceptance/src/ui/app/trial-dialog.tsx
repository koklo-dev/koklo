import { useModuleHost } from "@koklo/shell";
import { Button, Modal } from "@koklo/ui";
import { type FormEvent, useId, useState } from "react";
import type { ProposalRead } from "../../operations/read-proposal.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { ERROR, FIELD, INPUT, LABEL } from "./styles.ts";

type Trial = NonNullable<ProposalRead["proposal"]>["trials"][number];

/** One line per step or expected result, blank lines dropped, four at most. */
export const linesOf = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 4);

/**
 * Adding a trial (its group and features, then its words) or editing one (its words): what she does, how (four steps at
 * most), what should happen and the minutes it takes. A refusal says why and keeps what was typed.
 */
export function TrialDialog({
  version,
  trial,
  groups,
  onClose,
  onSaved,
  m,
}: {
  version: string;
  /** The trial edited; null to add one. */
  trial: Trial | null;
  groups: ProposalRead["groups"];
  onClose(): void;
  onSaved(): void;
  m: Messages;
}) {
  const { projectId, call, proposalErrorText } = useModuleHost();
  const ids = {
    title: useId(),
    group: useId(),
    steps: useId(),
    expected: useId(),
    minutes: useId(),
  };
  const [group, setGroup] = useState(trial?.group.id ?? groups[0]?.id ?? "");
  const [features, setFeatures] = useState<string[]>(
    trial ? [...trial.features] : groups[0]?.features[0] ? [groups[0].features[0].id] : [],
  );
  const [title, setTitle] = useState(trial?.title ?? "");
  const [steps, setSteps] = useState((trial?.steps ?? []).join("\n"));
  const [expected, setExpected] = useState((trial?.expected ?? []).join("\n"));
  const [minutes, setMinutes] = useState(String(trial?.minutes ?? 3));
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const shown = groups.find((item) => item.id === group);
  const pick = (id: string) => {
    setGroup(id);
    const first = groups.find((item) => item.id === id)?.features[0];
    setFeatures(first ? [first.id] : []);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFailure(null);
    const words = {
      title: title.trim(),
      steps: linesOf(steps),
      expected: linesOf(expected),
      minutes: Math.max(1, Math.min(30, Number.parseInt(minutes, 10) || 3)),
    };
    const saved = trial
      ? call("acceptance.editTrial", { projectId, versionId: version, trial: trial.key, ...words })
      : call("acceptance.addTrial", { projectId, versionId: version, group, features, ...words });
    saved.then(
      () => {
        setSaving(false);
        onSaved();
      },
      (error: unknown) => {
        setSaving(false);
        setFailure(proposalErrorText(error) ?? m["acceptance.trialForm.failed"]());
      },
    );
  };
  return (
    <Modal
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={
        trial
          ? m["acceptance.trialForm.editTitle"]({ trial: trial.key })
          : m["acceptance.trialForm.addTitle"]()
      }
      closeLabel={m["acceptance.trialForm.cancel"]()}
      width={560}
    >
      <form
        onSubmit={submit}
        style={{ display: "flex", flexDirection: "column", gap: 14, marginBlockStart: 16 }}
      >
        {trial ? null : (
          <div style={FIELD}>
            <label htmlFor={ids.group} style={LABEL}>
              {m["acceptance.trialForm.group"]()}
            </label>
            <select
              id={ids.group}
              style={INPUT}
              value={group}
              onChange={(event) => pick(event.target.value)}
            >
              {groups.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
            {(shown?.features ?? []).map((feature) => (
              <label key={feature.id} style={{ display: "flex", gap: 8, fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={features.includes(feature.id)}
                  onChange={(event) =>
                    setFeatures((before) =>
                      event.target.checked
                        ? [...before, feature.id]
                        : before.filter((id) => id !== feature.id),
                    )
                  }
                />
                {`${feature.id} · ${feature.title}`}
              </label>
            ))}
          </div>
        )}
        <div style={FIELD}>
          <label htmlFor={ids.title} style={LABEL}>
            {m["acceptance.trialForm.title"]()}
          </label>
          <input
            id={ids.title}
            style={INPUT}
            maxLength={80}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>
        <div style={FIELD}>
          <label htmlFor={ids.steps} style={LABEL}>
            {m["acceptance.trialForm.steps"]()}
          </label>
          <textarea
            id={ids.steps}
            style={INPUT}
            rows={4}
            value={steps}
            onChange={(event) => setSteps(event.target.value)}
          />
        </div>
        <div style={FIELD}>
          <label htmlFor={ids.expected} style={LABEL}>
            {m["acceptance.trialForm.expected"]()}
          </label>
          <textarea
            id={ids.expected}
            style={INPUT}
            rows={3}
            value={expected}
            onChange={(event) => setExpected(event.target.value)}
          />
        </div>
        <div style={{ ...FIELD, maxInlineSize: 120 }}>
          <label htmlFor={ids.minutes} style={LABEL}>
            {m["acceptance.trialForm.minutes"]()}
          </label>
          <input
            id={ids.minutes}
            style={INPUT}
            inputMode="numeric"
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
          />
        </div>
        {failure ? (
          <p role="alert" style={ERROR}>
            {failure}
          </p>
        ) : null}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button type="button" onClick={onClose}>
            {m["acceptance.trialForm.cancel"]()}
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {m["acceptance.trialForm.save"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
