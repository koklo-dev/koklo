import { readOf, useModuleHost } from "@koklo/shell";
import { Button, Icon, Modal, useFormat } from "@koklo/ui";
import {
  type CSSProperties,
  type FormEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { REPORT_DECISIONS } from "../../db/tables.ts";
import { SIGN_WORDS_MAX } from "../../domain/report.ts";
import type { readClientReport } from "../../operations/sign.ts";
import { type Messages, MUTED, STRONG } from "./trials-parts.tsx";

export type ClientReport = Awaited<ReturnType<(typeof readClientReport)["run"]>>;
type Report = NonNullable<ClientReport["report"]>;
type Decision = (typeof REPORT_DECISIONS)[number];

/** Her report, then the address where she signs it, and the thanks once she did: `/report`, `/report/declined`. */
export const REPORT_ROUTE = "/report";
export const DECLINED_ROUTE = "/report/declined";

// The boards' tokens (FinMarieEssaisFaits, FinMariePVSigner, FinMariePVSigne); a module ships no stylesheet.
const BANNER: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  boxSizing: "border-box",
  minBlockSize: 67,
  marginBlockStart: 17,
  padding: "10px 14px 10px 18px",
  borderRadius: 18,
  background: "var(--ko-green-bg)",
};
const FORM: CSSProperties = { display: "flex", flexDirection: "column", marginBlockStart: 14 };
const SUMMARY: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 194px) minmax(0, 1fr)",
  margin: 0,
  border: "1px solid var(--ko-border)",
  borderRadius: 16,
  overflow: "hidden",
  fontSize: 15,
  lineHeight: "21px",
};
const CELL: CSSProperties = { margin: 0, padding: "11px 16px" };
const RULE: CSSProperties = { borderBlockStart: "1px solid var(--ko-border)" };
const CHOICES: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 9.5,
  margin: "15px 0 0",
  padding: "0 2px",
  border: 0,
};
const CHOICE: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: 13,
  paddingInlineStart: 3,
  fontSize: 15,
  lineHeight: "21px",
  cursor: "pointer",
};
const RADIO: CSSProperties = {
  inlineSize: 18,
  blockSize: 18,
  margin: "3px 0 0",
  flex: "none",
  accentColor: "var(--ko-ink)",
};
const FIELD: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  marginBlockStart: 6,
  padding: "10px 14px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 14,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 15,
  lineHeight: 1.5,
  resize: "none",
};
const ACTIONS: CSSProperties = {
  display: "flex",
  justifyContent: "flex-end",
  gap: 8,
  marginBlockStart: 16,
};
/** "Pas encore": the board's text button, in medium weight. */
const LATER: CSSProperties = { paddingInline: 16, fontWeight: 500 };
const SEAL: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  inlineSize: 56,
  blockSize: 56,
  borderRadius: 28,
  background: "var(--ko-green-bg)",
  color: "var(--ko-green-text)",
};
const THANKS: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 14,
  marginBlockStart: 38,
  textAlign: "center",
};

/**
 * `acceptance.clientReport`, read once she played every trial or opens her thanks (`enabled`), again once per
 * `acceptance.changed`; what was read stays when a later read fails.
 */
export function useClientReport(enabled: boolean) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [report, setReport] = useState<ClientReport | undefined>(undefined);
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    if (!enabled) return;
    read<ClientReport>("acceptance.clientReport", { projectId }).then(
      (data) => mine === latest.current && setReport(data),
      () => undefined,
    );
  }, [read, projectId, enabled]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { report, reload };
}

/** `Marie` of `Marie Lefèvre`: the thanks speak to her by her first name. */
export const firstNameOf = (report: Report | null | undefined): string =>
  report?.content.signer?.name.trim().split(/\s+/)[0] ?? "";

/**
 * The green card once she played every trial (board FinMarieEssaisFaits): that they are all done, with the button to
 * sign the report once the team sent it; before that, that the team prepares it; once she signed, that she did.
 */
export function DoneCard({
  report,
  onSign,
  onSeen,
  m,
}: {
  report: ClientReport | undefined;
  onSign(): void;
  onSeen(): void;
  m: Messages;
}) {
  const titleId = useId();
  const waiting = report?.report ?? null;
  const signed = waiting?.signature && waiting.signature.decision !== "refused";
  return (
    <section style={BANNER} aria-labelledby={titleId}>
      <Icon
        name={signed ? "verified" : "check_circle"}
        size={22}
        style={{ color: "var(--ko-green-text)", flex: "none" }}
      />
      <div
        style={{
          flex: 1,
          minInlineSize: 0,
          display: "grid",
          paddingBlockStart: 2,
          lineHeight: "20px",
        }}
      >
        <strong id={titleId} style={{ ...STRONG, fontSize: 15, lineHeight: "19px" }}>
          {m["acceptance.client.doneTitle"]()}
        </strong>
        <span style={{ fontSize: 14, color: "var(--ko-muted)" }}>
          {signed
            ? m["acceptance.client.doneSigned"]()
            : waiting
              ? m["acceptance.client.doneSign"]()
              : m["acceptance.client.doneWait"]()}
        </span>
      </div>
      {signed ? (
        <Button onClick={onSeen}>{m["acceptance.client.signedAction"]()}</Button>
      ) : waiting && report?.canSign ? (
        <Button variant="primary" icon="draw" onClick={onSign}>
          {m["acceptance.client.signAction"]()}
        </Button>
      ) : null}
    </section>
  );
}

/** What the dialog says of her trials, of what was fixed and of what comes next, from the report as it was sent. */
function SummaryRows({ report, m }: { report: Report; m: Messages }) {
  const format = useFormat();
  const day = (value: string) => format.calendarDate(value, { day: "numeric", month: "short" });
  const { content } = report;
  const rows: [string, string][] = [
    [
      m["acceptance.sign.trials"](),
      m["acceptance.sign.trialsValue"]({
        count: content.trials.played,
        from: day(content.startsOn),
        to: day(content.endsOn),
      }),
    ],
    [
      m["acceptance.sign.fixed"](),
      content.fixed.length > 0 ? content.fixed.join(" · ") : m["acceptance.sign.noneFixed"](),
    ],
    [m["acceptance.sign.later"](), content.notes.later ?? m["acceptance.sign.noLater"]()],
  ];
  return (
    <dl style={SUMMARY}>
      {rows.map(([label, value], index) => (
        <div key={label} style={{ display: "contents" }}>
          <dt style={{ ...CELL, ...STRONG, ...(index > 0 ? RULE : {}) }}>{label}</dt>
          <dd style={{ ...CELL, ...(index > 0 ? RULE : {}), color: "var(--ko-muted)" }}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * `Signer le procès-verbal` (board FinMariePVSigner): the project and version, her trials, what was fixed and what comes
 * next, then her decision: she accepts, accepts with reserves (her words, one per line) or does not accept yet (her
 * words). `Pas encore` closes it; the dialog stays open with her words and says why when the signature is refused.
 */
export function SignDialog({
  report,
  onClose,
  onSign,
  errorText,
  m,
}: {
  report: Report;
  onClose(): void;
  /** Resolves once her decision is recorded; rejects with what went wrong. */
  onSign(decision: Decision, words: string): Promise<void>;
  errorText(error: unknown): string | undefined;
  m: Messages;
}) {
  const [decision, setDecision] = useState<Decision>("accepted");
  const [words, setWords] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const ids = { name: useId(), field: useId(), error: useId() };
  const needsWords = decision !== "accepted";
  const close = () => {
    if (!busy) onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || (needsWords && words.trim() === "")) return;
    setBusy(true);
    setFailure(null);
    onSign(decision, needsWords ? words : "").then(
      () => setBusy(false),
      (error: unknown) => {
        setBusy(false);
        setFailure(errorText(error) ?? m["acceptance.sign.failed"]());
      },
    );
  };
  const choices: Decision[] = ["accepted", "reserves", "refused"];
  return (
    <Modal
      open
      onOpenChange={(open) => !open && close()}
      // The board sets her dialog's title without the shared title's tighter spacing.
      title={<span style={{ letterSpacing: 0 }}>{m["acceptance.sign.title"]()}</span>}
      subtitle={m["acceptance.sign.product"]({
        project: report.content.project,
        version: report.content.version,
      })}
      closeLabel={m["acceptance.sign.close"]()}
      width={580}
    >
      <form onSubmit={submit} style={FORM}>
        <SummaryRows report={report} m={m} />
        <fieldset style={CHOICES}>
          <legend style={{ ...STRONG, padding: 0, marginBlockEnd: 8, fontSize: 15 }}>
            {m["acceptance.sign.decision"]()}
          </legend>
          {choices.map((choice) => (
            <label key={choice} style={CHOICE}>
              <input
                type="radio"
                name={ids.name}
                value={choice}
                style={RADIO}
                checked={decision === choice}
                disabled={busy}
                onChange={() => setDecision(choice)}
              />
              <span>{m[`acceptance.sign.${choice}`]()}</span>
            </label>
          ))}
        </fieldset>
        {needsWords ? (
          <label htmlFor={ids.field} style={{ ...STRONG, marginBlockStart: 14, fontSize: 15 }}>
            {decision === "reserves"
              ? m["acceptance.sign.reservesLabel"]()
              : m["acceptance.sign.refusedLabel"]()}
            <textarea
              id={ids.field}
              rows={3}
              maxLength={SIGN_WORDS_MAX}
              value={words}
              readOnly={busy}
              aria-invalid={failure !== null}
              aria-describedby={failure ? ids.error : undefined}
              onChange={(event) => setWords(event.target.value)}
              style={{ ...FIELD, fontWeight: 400 }}
            />
          </label>
        ) : null}
        {failure ? (
          <p
            id={ids.error}
            role="alert"
            style={{ margin: "12px 0 0", fontSize: 14, color: "var(--ko-danger-text)" }}
          >
            {failure}
          </p>
        ) : null}
        <div style={ACTIONS}>
          <Button variant="quiet" onClick={close} disabled={busy} style={LATER}>
            {m["acceptance.sign.cancel"]()}
          </Button>
          <Button
            type="submit"
            variant="primary"
            icon={decision === "refused" ? "send" : "draw"}
            disabled={busy || (needsWords && words.trim() === "")}
            aria-busy={busy || undefined}
          >
            {busy
              ? m["acceptance.sign.sending"]()
              : decision === "refused"
                ? m["acceptance.sign.submitRefused"]()
                : m["acceptance.sign.submit"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Her thanks once she signed (board FinMariePVSigne): the seal, `Merci Marie, votre site peut être mis en ligne`, where the
 * team puts it online and that a copy leaves by email, and `Retour au bureau`. Once she declined, that the team takes it
 * from here. Without a signature, that nothing waits for her.
 */
export function ThanksPage({
  report,
  declined,
  onDesktop,
  m,
}: {
  report: ClientReport | undefined;
  declined: boolean;
  onDesktop(): void;
  m: Messages;
}) {
  const shown = report?.report ?? null;
  const signature = shown?.signature ?? null;
  const name = firstNameOf(shown);
  const named = name === "" ? "no" : "yes";
  const kind: "signed" | "declined" | "none" =
    signature && signature.decision !== "refused" ? "signed" : declined ? "declined" : "none";
  if (kind === "none") {
    return report ? <p style={MUTED}>{m["acceptance.thanks.none"]()}</p> : null;
  }
  const address = shown?.content.production ?? null;
  return (
    <div style={THANKS}>
      <span style={SEAL}>
        <Icon name="verified" size={30} />
      </span>
      <h1
        style={{
          margin: "7px 0 0",
          fontSize: 30,
          fontWeight: 600,
          letterSpacing: "-0.02em",
          lineHeight: 1.2,
        }}
      >
        {kind === "signed"
          ? m["acceptance.thanks.title"]({ name, named })
          : m["acceptance.thanks.refusedTitle"]({ name, named })}
      </h1>
      <p
        style={{
          ...MUTED,
          maxInlineSize: 580,
          marginBlockStart: 5,
          fontSize: 17,
          lineHeight: "26px",
        }}
      >
        {kind === "signed"
          ? m["acceptance.thanks.text"]({ address: address ?? "none" })
          : m["acceptance.thanks.refusedText"]()}
        {signature?.decision === "reserves" ? ` ${m["acceptance.thanks.reserves"]()}` : ""}
      </p>
      <Button onClick={onDesktop} style={{ marginBlockStart: 2, fontWeight: 500 }}>
        {m["acceptance.thanks.back"]()}
      </Button>
    </div>
  );
}
