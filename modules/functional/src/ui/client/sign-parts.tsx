import { Button, Icon, Modal, useFormat } from "@koklo/ui";
import { type CSSProperties, type FormEvent, useId, useState } from "react";
import { type Messages, STRONG } from "./parts.tsx";
import type { ClientSpec } from "./use-client-spec.ts";

// The boards' tokens (FinMarieToutValide, FinMarieSigner); a module ships no stylesheet.
const BANNER: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  padding: "14px 14px 14px 18px",
  borderRadius: 18,
  background: "var(--ko-green-bg)",
};
const FORM: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 18,
  marginBlockStart: 16,
};
const SUMMARY: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 13fr) minmax(0, 18fr)",
  margin: 0,
  border: "1px solid var(--ko-border)",
  borderRadius: 16,
  overflow: "hidden",
  fontSize: 15,
  lineHeight: 1.5,
};
const CELL: CSSProperties = { margin: 0, padding: "11px 16px" };
const RULE: CSSProperties = { borderBlockStart: "1px solid var(--ko-border)" };
const CHECK: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: 12,
  fontSize: 15,
  lineHeight: 1.45,
  cursor: "pointer",
};
const BOX: CSSProperties = {
  inlineSize: 20,
  blockSize: 20,
  margin: "1px 0 0",
  flex: "none",
  accentColor: "var(--ko-ink)",
};
const NOTE: CSSProperties = { margin: 0, fontSize: 14, lineHeight: 1.55, color: "var(--ko-muted)" };
const ACTIONS: CSSProperties = { display: "flex", justifyContent: "flex-end", gap: 8 };
/** "Pas encore": the board's text button, in medium weight. */
const LATER: CSSProperties = { paddingInline: 14, fontWeight: 500 };

/**
 * The green banner once every group is validated (board FinMarieToutValide): `Tout est validé`, that signing lets the team
 * build, and `Signer la version`. Once signed, it says when instead, without a button.
 */
export function SignBanner({ spec, onSign, m }: { spec: ClientSpec; onSign(): void; m: Messages }) {
  const format = useFormat();
  const titleId = useId();
  const version = spec.version ?? "";
  if (spec.signature) {
    return (
      <section role="status" style={BANNER} aria-labelledby={titleId}>
        <Icon name="verified" size={22} style={{ color: "var(--ko-green-text)" }} />
        <div style={{ flex: 1, minInlineSize: 0, display: "grid", gap: 2 }}>
          <strong id={titleId} style={{ ...STRONG, fontSize: 15 }}>
            {m["functional.client.signed"]({
              version,
              date: format.date(spec.signature.at, { day: "numeric", month: "short" }),
            })}
          </strong>
          <span style={{ fontSize: 14 }}>{m["functional.client.signedLead"]()}</span>
        </div>
      </section>
    );
  }
  return (
    <section style={BANNER} aria-labelledby={titleId}>
      <Icon name="check_circle" size={22} style={{ color: "var(--ko-green-text)" }} />
      <div style={{ flex: 1, minInlineSize: 0, display: "grid", gap: 2, lineHeight: 1.35 }}>
        <strong id={titleId} style={{ ...STRONG, fontSize: 15 }}>
          {m["functional.client.signReady"]()}
        </strong>
        <span style={{ fontSize: 14 }}>{m["functional.client.signReadyLead"]({ version })}</span>
      </div>
      <Button variant="primary" icon="signature" onClick={onSign}>
        {m["functional.client.sign"]()}
      </Button>
    </section>
  );
}

/** "A et B", "A, B et C": what comes next, in the reader's language. */
function listOf(items: readonly string[], locale: string): string {
  try {
    return new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
  } catch {
    return items.join(", ");
  }
}

/**
 * `Signer la version 0.1.0` (board FinMarieSigner): the project and the agency, what she signs (what her site will do,
 * and what the next version holds when something is planned there), the box she checks to say she read it, the note
 * that the signature starts the build, `Pas encore` and `Signer la version`, which waits for the box. The dialog stays
 * open and says why when the signature is refused.
 */
export function SignDialog({
  open,
  spec,
  project,
  onOpenChange,
  onSign,
  errorText,
  m,
}: {
  open: boolean;
  spec: ClientSpec;
  /** The project's name; empty while it is not known. */
  project: string;
  onOpenChange(open: boolean): void;
  /** Resolves once the version is signed; rejects with what went wrong. */
  onSign(): Promise<void>;
  errorText(error: unknown): string | undefined;
  m: Messages;
}) {
  const format = useFormat();
  const [read, setRead] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const checkId = useId();
  const version = spec.version ?? "";
  const features = spec.groups.reduce((sum, group) => sum + group.features.length, 0);
  const change = (next: boolean) => {
    if (busy) return;
    if (!next) {
      setRead(false);
      setFailure(null);
    }
    onOpenChange(next);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !read) return;
    setBusy(true);
    setFailure(null);
    onSign().then(
      () => {
        setBusy(false);
        setRead(false);
        onOpenChange(false);
      },
      (error: unknown) => {
        setBusy(false);
        setFailure(errorText(error) ?? m["functional.client.signFailed"]());
      },
    );
  };
  return (
    <Modal
      open={open}
      onOpenChange={change}
      title={m["functional.client.signTitle"]({ version })}
      subtitle={
        project
          ? m["functional.client.signWho"]({ project, agency: spec.agency.name })
          : spec.agency.name
      }
      closeLabel={m["functional.client.signClose"]()}
      width={580}
    >
      <form onSubmit={submit} style={FORM}>
        <dl style={SUMMARY} aria-label={m["functional.client.signSummary"]()}>
          <dt style={{ ...CELL, ...STRONG }}>{m["functional.client.group"]()}</dt>
          <dd style={CELL}>
            {m["functional.client.signSiteDetail"]({ groups: spec.groups.length, features })}
          </dd>
          {spec.next ? (
            <>
              <dt style={{ ...CELL, ...RULE, ...STRONG }}>{m["functional.client.signNext"]()}</dt>
              <dd style={{ ...CELL, ...RULE }}>
                {m["functional.client.signNextDetail"]({
                  items: listOf(spec.next.items, format.locale),
                  version: spec.next.version,
                })}
              </dd>
            </>
          ) : null}
        </dl>
        <label htmlFor={checkId} style={CHECK}>
          <input
            id={checkId}
            type="checkbox"
            style={BOX}
            checked={read}
            disabled={busy}
            onChange={(event) => setRead(event.target.checked)}
          />
          <span>{m["functional.client.signCheck"]({ version })}</span>
        </label>
        <p style={NOTE}>{m["functional.client.signNote"]()}</p>
        {failure ? (
          <p role="alert" style={{ margin: 0, color: "var(--ko-danger-text)" }}>
            {failure}
          </p>
        ) : null}
        <div style={ACTIONS}>
          <Button variant="quiet" onClick={() => change(false)} disabled={busy} style={LATER}>
            {m["functional.client.signLater"]()}
          </Button>
          <Button
            type="submit"
            variant="primary"
            icon="signature"
            disabled={busy || !read}
            aria-busy={busy || undefined}
          >
            {busy ? m["functional.client.signing"]() : m["functional.client.sign"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
