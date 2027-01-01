import { useModuleHost } from "@koklo/shell";
import { Button, Modal } from "@koklo/ui";
import { type CSSProperties, type FormEvent, useId, useRef, useState } from "react";
import { numberRefusal, versionNumberOf } from "../../domain/page.ts";
import type { VersionLine, VersionsList } from "./list.ts";
import type { Messages } from "./parts.tsx";
import { ACTIONS, LEAD, MUTED, STRONG } from "./styles.ts";

const FIELD: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  blockSize: 42,
  padding: "0 14px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 15,
};
const FIELD_INVALID: CSSProperties = { ...FIELD, borderColor: "var(--ko-danger)" };
const BLOCK: CSSProperties = { display: "flex", flexDirection: "column", gap: 6 };
const HELP: CSSProperties = { margin: 0, fontSize: 13, color: "var(--ko-muted)" };
const ERROR: CSSProperties = { margin: 0, fontSize: 13, color: "var(--ko-danger-text)" };
/** "Annuler": the board's text button, in medium weight. */
const CANCEL: CSSProperties = { paddingInline: 14, fontWeight: 500 };

/** The number and goal typed, what keeps the number, and creating the version; all written again when it closes. */
function useNewVersionForm(
  list: VersionsList,
  onOpenChange: (open: boolean) => void,
  onCreated: (version: VersionLine) => void,
  m: Messages,
) {
  const host = useModuleHost();
  const proposed = `v${list.proposed}`;
  const [number, setNumber] = useState(proposed);
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const taken = list.versions.map((line) => line.number);
  const refusal = numberRefusal(number, taken);
  const said =
    refusal?.reason === "taken"
      ? m["versions.create.taken"]({ version: refusal.version })
      : refusal?.reason === "invalid" && number.trim() !== ""
        ? m["versions.create.invalid"]()
        : refused;
  const reset = () => {
    setNumber(proposed);
    setGoal("");
    setRefused(null);
  };
  const change = (next: boolean) => {
    if (busy) return;
    if (!next) reset();
    onOpenChange(next);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const typed = versionNumberOf(number);
    if (!typed || refusal) {
      if (!typed) setRefused(m["versions.create.invalid"]());
      field.current?.focus();
      return;
    }
    setBusy(true);
    setRefused(null);
    host
      .call<VersionLine>("versions.create", { projectId: host.projectId, number: typed, goal })
      .then(
        (made) => {
          setBusy(false);
          reset();
          onOpenChange(false);
          onCreated(made);
        },
        (error: unknown) => {
          setBusy(false);
          setRefused(host.proposalErrorText(error) ?? m["versions.create.failed"]());
          field.current?.focus();
        },
      );
  };
  return { number, setNumber, goal, setGoal, busy, said, setRefused, change, submit, field };
}

/**
 * "Nouvelle version" (board FinParNouvelle): the number Koklo proposes (the minor after the highest version), a sentence
 * for its goal if wanted, and what comes next. A number that is not one, or that the project already has, says so under
 * the field and is not sent; a refusal of the API (a version opened meanwhile, a number below a signed version) says
 * its reason there too. The dialog keeps what was typed when it fails.
 */
export function NewVersionDialog({
  open,
  list,
  onOpenChange,
  onCreated,
  m,
}: {
  open: boolean;
  list: VersionsList;
  onOpenChange(open: boolean): void;
  /** The version was opened: the window shows its page. */
  onCreated(version: VersionLine): void;
  m: Messages;
}) {
  const form = useNewVersionForm(list, onOpenChange, onCreated, m);
  const { number, goal, busy, said, field } = form;
  const numberId = useId();
  const helpId = useId();
  const errorId = useId();
  const goalId = useId();
  return (
    <Modal
      open={open}
      onOpenChange={form.change}
      title={m["versions.create.title"]()}
      subtitle={m["versions.create.subtitle"]()}
      closeLabel={m["versions.create.close"]()}
      width={540}
      plain={false}
      // The board pins the window's top 232 px above the middle, so it does not move when a refusal shows.
      lift={232}
      initialFocus={field}
    >
      <form
        onSubmit={form.submit}
        noValidate
        style={{ display: "flex", flexDirection: "column", gap: 18, marginBlockStart: 18 }}
      >
        <div style={BLOCK}>
          <label htmlFor={numberId} style={{ ...STRONG, fontSize: 14 }}>
            {m["versions.create.number"]()}
          </label>
          <input
            ref={field}
            id={numberId}
            style={said ? FIELD_INVALID : FIELD}
            value={number}
            maxLength={32}
            autoComplete="off"
            spellCheck={false}
            readOnly={busy}
            aria-invalid={said ? true : undefined}
            aria-describedby={said ? `${errorId} ${helpId}` : helpId}
            onChange={(event) => {
              form.setNumber(event.target.value);
              form.setRefused(null);
            }}
          />
          {said ? (
            <p id={errorId} role="alert" style={ERROR}>
              {said}
            </p>
          ) : null}
          <p id={helpId} style={HELP}>
            {m["versions.create.proposed"]()}
          </p>
        </div>
        <div style={BLOCK}>
          <label htmlFor={goalId} style={{ fontSize: 14 }}>
            <span style={STRONG}>{m["versions.create.goal"]()}</span>
            <span style={MUTED}>
              {" · "}
              {m["versions.create.optional"]()}
            </span>
          </label>
          <input
            id={goalId}
            style={FIELD}
            value={goal}
            maxLength={500}
            readOnly={busy}
            placeholder={m["versions.create.goalPlaceholder"]()}
            onChange={(event) => form.setGoal(event.target.value)}
          />
        </div>
        <p style={{ ...LEAD, fontSize: 14 }}>
          {m["versions.create.note"]({
            client: list.client ?? m["versions.client.fallbackName"](),
          })}
        </p>
        {/* The board's window ends 24 px under its buttons, closer than the window's own padding. */}
        <div style={{ ...ACTIONS, marginBlockEnd: -4 }}>
          <Button variant="quiet" onClick={() => form.change(false)} disabled={busy} style={CANCEL}>
            {m["versions.create.cancel"]()}
          </Button>
          <Button type="submit" variant="primary" disabled={busy} aria-busy={busy || undefined}>
            {busy ? m["versions.create.creating"]() : m["versions.create.submit"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
