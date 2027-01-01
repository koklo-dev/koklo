import { MAX_CLIENT_CHANGE_LENGTH } from "@koklo/kit";
import {
  type AppWindowProps,
  useKokloPage,
  useModuleHost,
  useShell,
  WindowBreadcrumb,
} from "@koklo/shell";
import { Button, Icon, Modal, SkeletonList, useFormat, useWebFonts } from "@koklo/ui";
import {
  type CSSProperties,
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { SWATCH_EDGE } from "../app/styles.ts";
import { fontOf } from "../render/samples.tsx";
import { paletteOf } from "../render/tokens.ts";
import { CLIENT_STATES, type Messages, messagesFor } from "./parts.ts";
import {
  type ClientSystemChange,
  type ClientSystemRead,
  useClientSystem,
} from "./use-client-system.ts";

// The layout of her other pages (her functional spec, her screens); a module ships no stylesheet.
const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 22,
  minBlockSize: "100%",
  maxInlineSize: 1040,
  padding: "34px clamp(16px, 4cqi, 40px) 24px",
  containerType: "inline-size",
};
const ROW: CSSProperties = { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12 };
/** A button that wraps its words rather than leave a narrow window (phone width). */
const FITS: CSSProperties = {
  maxInlineSize: "100%",
  blockSize: "auto",
  minBlockSize: "var(--ko-control-md)",
  paddingBlock: 8,
  lineHeight: 1.25,
  whiteSpace: "normal",
  textAlign: "start",
};
const H1: CSSProperties = {
  margin: 0,
  fontSize: 28,
  fontWeight: 600,
  letterSpacing: "-0.02em",
  lineHeight: 1.2,
};
const H2: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600 };
const LEAD: CSSProperties = { margin: 0, fontSize: 15, color: "var(--ko-muted)" };
const MUTED: CSSProperties = { margin: 0, color: "var(--ko-muted)" };
const BOX: CSSProperties = {
  margin: 0,
  padding: 0,
  listStyle: "none",
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
  overflow: "hidden",
};
const COLORS: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
  gap: "18px 14px",
  margin: 0,
  padding: 0,
  listStyle: "none",
};
const SWATCH: CSSProperties = {
  display: "block",
  blockSize: 64,
  borderRadius: 14,
  boxShadow: SWATCH_EDGE(),
};
const SAMPLE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 6,
  padding: "18px 22px",
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
};
const ELEMENT: CSSProperties = {
  display: "flex",
  alignItems: "baseline",
  flexWrap: "wrap",
  columnGap: 6,
  rowGap: 2,
  padding: "11px 18px",
  borderBlockEnd: "1px solid var(--ko-border)",
  marginBlockEnd: -1,
  fontSize: 15,
};
const EXCHANGE: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 10,
  margin: 0,
  padding: "16px 18px",
  borderRadius: 18,
  background: "var(--ko-blue-bg)",
};
// Her words as she wrote them: line breaks kept, nothing read as markup (React puts them in as text).
const WORDS: CSSProperties = {
  margin: 0,
  fontSize: 15,
  lineHeight: 1.5,
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
};
const KOKLO_LINK: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "8px 4px",
  border: 0,
  background: "transparent",
  color: "var(--ko-koklo-text)",
  font: "inherit",
  fontSize: 15,
  fontWeight: 600,
  cursor: "pointer",
};
const FIELD: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  padding: "12px 14px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 14,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 15,
  lineHeight: 1.5,
  resize: "none",
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 10 }} aria-labelledby={id}>
      <h2 id={id} style={H2}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Her requests and whether the last one waits for the team (the blue box of FinMarieReponse). */
function Requests({
  changes,
  day,
  m,
}: {
  changes: readonly ClientSystemChange[];
  day(at: string): string;
  m: Messages;
}) {
  const waiting = changes.some((change) => change.open);
  return (
    <section style={EXCHANGE} aria-label={m["design.change.exchange"]()}>
      {changes.map((change) => (
        <p key={change.id} dir="auto" style={WORDS}>
          <b style={{ fontWeight: 600 }}>
            {change.mine
              ? m["design.change.mine"]({ date: day(change.at) })
              : change.author
                ? m["design.change.by"]({ person: change.author, date: day(change.at) })
                : m["design.change.nobody"]({ date: day(change.at) })}
          </b>
          {" · "}
          {m["design.change.quote"]({ text: change.text })}
        </p>
      ))}
      {waiting ? <p style={{ ...MUTED, fontSize: 14 }}>{m["design.change.waiting"]()}</p> : null}
    </section>
  );
}

/**
 * "Demander un changement" (the dialog of board FinMarieChangement): "Qu'aimeriez-vous changer ?", her words, the note
 * that the team adjusts it and sends it back (on "La charte", KO-703, and on a screen, KO-808), "Annuler" and "Envoyer à l'équipe", which waits for words. It stays open
 * with what she typed when it fails, and says why.
 */
export function ChangeDialog({
  open,
  subtitle,
  note,
  onOpenChange,
  onSend,
  errorText,
  m,
}: {
  open: boolean;
  /** What she asks a change on: "La charte", a screen's title. */
  subtitle: string;
  /** The note under her words: who receives it and what they do. */
  note: string;
  onOpenChange(open: boolean): void;
  onSend(text: string): Promise<void>;
  errorText(error: unknown): string | undefined;
  m: Messages;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const ids = { field: useId(), note: useId(), error: useId() };
  const empty = text.trim() === "";
  const change = (next: boolean) => {
    if (busy) return;
    if (!next) {
      setText("");
      setFailure(null);
    }
    onOpenChange(next);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || empty) return;
    setBusy(true);
    setFailure(null);
    onSend(text).then(
      () => {
        setBusy(false);
        setText("");
        onOpenChange(false);
      },
      (error: unknown) => {
        setBusy(false);
        setFailure(errorText(error) ?? m["design.change.failed"]());
        field.current?.focus();
      },
    );
  };
  return (
    <Modal
      open={open}
      onOpenChange={change}
      title={m["design.change.title"]()}
      subtitle={subtitle}
      closeLabel={m["design.change.close"]()}
      width={540}
      initialFocus={field}
    >
      <form
        onSubmit={submit}
        style={{ display: "flex", flexDirection: "column", gap: 16, marginBlockStart: 16 }}
      >
        <label htmlFor={ids.field} style={{ fontWeight: 600, fontSize: 15 }}>
          {m["design.change.label"]()}
        </label>
        <textarea
          id={ids.field}
          ref={field}
          rows={4}
          maxLength={MAX_CLIENT_CHANGE_LENGTH}
          value={text}
          readOnly={busy}
          aria-invalid={failure !== null}
          aria-describedby={`${ids.note}${failure ? ` ${ids.error}` : ""}`}
          onChange={(event) => setText(event.target.value)}
          style={FIELD}
        />
        <p id={ids.note} style={{ ...MUTED, fontSize: 14, lineHeight: 1.5 }}>
          {note}
        </p>
        {failure ? (
          <p
            id={ids.error}
            role="alert"
            style={{ margin: 0, fontSize: 14, color: "var(--ko-danger-text)" }}
          >
            {failure}
          </p>
        ) : null}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button
            variant="quiet"
            onClick={() => change(false)}
            disabled={busy}
            style={{ paddingInline: 14, fontWeight: 500 }}
          >
            {m["design.change.cancel"]()}
          </Button>
          <Button
            type="submit"
            variant="primary"
            icon="send"
            disabled={empty || busy}
            aria-busy={busy || undefined}
          >
            {busy ? m["design.change.sending"]() : m["design.change.send"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** What a validation came to, said under the buttons. */
type Said = { readonly kind: "busy" } | { readonly kind: "failed"; readonly text: string } | null;

/**
 * "La charte" as she reads it (KO-703; no board draws it, it follows her other pages): its state, who sent it when, her
 * requests, the colours with their usage, the texts in the proposed fonts, the elements of her screens in her words,
 * then "Valider la charte", "Demander un changement" (not while a request waits for the team) and "Un mot pas clair ?".
 * Once validated: when, by whom, and no button.
 */
export function ClientSystemPage({
  read,
  onValidate,
  onRequestChange,
  onAsk,
  errorText,
  m,
}: {
  read: ClientSystemRead & { readonly system: NonNullable<ClientSystemRead["system"]> };
  onValidate(): Promise<unknown>;
  onRequestChange(): void;
  onAsk(): void;
  errorText(error: unknown): string | undefined;
  m: Messages;
}) {
  const format = useFormat();
  const day = (at: string) => format.date(at, { day: "numeric", month: "short" });
  const [said, setSaid] = useState<Said>(null);
  const [announced, setAnnounced] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const { system, validated, sent } = read;
  const state = read.state ?? "to_validate";
  const look = CLIENT_STATES[state];
  // The sample stands on her product's page colour, in its ink and its own fonts (served by Koklo itself, KO-704).
  const palette = paletteOf(system);
  const { titles, text, sample } = system.typography;
  const fonts = useWebFonts([titles.font, text.font]);
  const validate = async () => {
    setSaid({ kind: "busy" });
    try {
      await onValidate();
      setSaid(null);
      setAnnounced(m["design.client.validated"]());
      title.current?.focus();
    } catch (error) {
      setSaid({ kind: "failed", text: errorText(error) ?? m["design.client.validateFailed"]() });
    }
  };
  const busy = said?.kind === "busy";
  return (
    <div style={PAGE} data-fonts={fonts ? "ready" : "loading"}>
      <div style={{ ...ROW, alignItems: "flex-start", flexWrap: "nowrap", gap: 14 }}>
        <div style={{ display: "grid", gap: 6, flex: 1, minInlineSize: 0 }}>
          <h1 ref={title} tabIndex={-1} style={{ ...H1, outline: "none" }}>
            {m["design.client.system"]()}
          </h1>
          <p style={LEAD}>{m["design.client.lead"]()}</p>
          {sent && !validated ? (
            <p style={{ ...LEAD, fontSize: 14 }}>
              {/* The sentence ends after the day: `le 4 févr.`, never `févr..`. */}
              {sent.by
                ? m["design.client.sentBy"]({
                    person: sent.by,
                    date: day(sent.at).replace(/\.$/, ""),
                  })
                : m["design.client.sentOn"]({ date: day(sent.at).replace(/\.$/, "") })}
            </p>
          ) : null}
        </div>
        <strong style={{ fontSize: 14, fontWeight: 600, color: look.color, paddingBlockStart: 10 }}>
          {m[look.label]()}
        </strong>
      </div>
      <p role="status" className="ko-visually-hidden">
        {busy ? m["design.client.validating"]() : announced}
      </p>
      {validated ? (
        <p style={{ ...ROW, gap: 8, margin: 0, fontSize: 15 }}>
          <Icon name="check_circle" size={20} style={{ color: "var(--ko-green-text)" }} />
          {validated.mine
            ? m["design.client.validatedMine"]({ date: day(validated.at) })
            : validated.by
              ? m["design.client.validatedBy"]({ person: validated.by, date: day(validated.at) })
              : m["design.client.validatedOn"]({ date: day(validated.at) })}
        </p>
      ) : null}
      {read.changes.length > 0 && !validated ? (
        <Requests changes={read.changes} day={day} m={m} />
      ) : null}
      <Section title={m["design.client.colors"]()}>
        <ul style={COLORS}>
          {system.colors.map((color) => (
            <li key={color.name} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span aria-hidden="true" style={{ ...SWATCH, background: color.value }} />
              <strong style={{ fontSize: 15, fontWeight: 600, marginBlockStart: 4 }}>
                {color.name}
              </strong>
              <span style={{ ...MUTED, fontSize: 14, lineHeight: 1.4 }}>{color.usage}</span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title={m["design.client.typography"]()}>
        <div
          style={{
            ...SAMPLE,
            background: palette.page,
            color: palette.ink,
          }}
        >
          <span
            style={{
              fontFamily: fontOf(titles),
              fontWeight: titles.weight,
              fontSize: 28,
              lineHeight: 1.2,
            }}
          >
            {sample?.title ?? m["design.client.sampleTitle"]()}
          </span>
          <span
            style={{
              fontFamily: fontOf(text),
              fontWeight: text.weight,
              fontSize: 16,
              lineHeight: 1.5,
            }}
          >
            {sample?.text ?? m["design.client.sampleText"]()}
          </span>
        </div>
        <p style={{ ...MUTED, fontSize: 14 }}>
          {m["design.client.titlesFont"]({ font: titles.font })}
          {" · "}
          {m["design.client.textFont"]({ font: text.font })}
        </p>
      </Section>
      {system.components.length > 0 ? (
        <Section title={m["design.client.components"]()}>
          <ul style={BOX}>
            {system.components.map((component) => (
              <li key={component.name} style={ELEMENT}>
                <strong style={{ fontWeight: 600 }}>{component.name}</strong>
                {component.role ? (
                  <span style={{ ...MUTED, fontSize: 14 }}>· {component.role}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {said?.kind === "failed" ? (
        <p role="alert" style={{ margin: 0 }}>
          {said.text}
        </p>
      ) : null}
      {validated ? null : (
        <div style={{ ...ROW, gap: 10, paddingInlineEnd: 14 }}>
          {read.canValidate ? (
            <Button
              variant="primary"
              icon="check"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={() => void validate()}
              style={FITS}
            >
              {m["design.client.validate"]()}
            </Button>
          ) : null}
          {read.canRequest ? (
            <Button
              variant="quiet"
              onClick={onRequestChange}
              style={{ ...FITS, paddingInline: 14, fontWeight: 500 }}
            >
              {m["design.client.requestChange"]()}
            </Button>
          ) : null}
          <span style={{ marginInlineStart: "auto" }}>
            <button type="button" style={KOKLO_LINK} onClick={onAsk}>
              <Icon name="auto_awesome" size={18} />
              {m["design.client.unclear"]()}
            </button>
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * "Votre projet › La charte" (KO-703): the design system the team sent her, read with `design.clientSystem`, which
 * gives her names, values and usages only. A Viewer reads and sees no button.
 */
export default function ClientSystemScreen({ navigate }: AppWindowProps) {
  const format = useFormat();
  const m = useMemo(() => messagesFor(format.locale), [format.locale]);
  const host = useModuleHost();
  const { openPanel } = useShell();
  const { load, reload } = useClientSystem();
  const [asking, setAsking] = useState(false);
  const [sent, setSent] = useState("");
  // Coming back to the window reads it again, quietly: the team may have sent it again meanwhile.
  const first = useRef(true);
  useEffect(() => {
    if (first.current && load.phase === "ready") void reload(true);
    first.current = false;
  }, [load.phase, reload]);
  const read = load.phase === "ready" ? load.read : undefined;
  useKokloPage(
    read?.system
      ? { title: m["design.client.system"](), subject: { deliverable: "design", page: "system" } }
      : undefined,
  );
  const breadcrumb = (
    <WindowBreadcrumb
      label={m["design.client.trail"]()}
      items={[
        { id: "project", label: m["design.client.project"](), onSelect: () => navigate("/") },
        { id: "system", label: m["design.client.system"]() },
      ]}
    />
  );
  if (load.phase === "loading") {
    return (
      <>
        {breadcrumb}
        <div style={PAGE}>
          <SkeletonList label={m["design.client.loading"]()} />
        </div>
      </>
    );
  }
  if (load.phase === "failed" || !read) {
    return (
      <>
        {breadcrumb}
        <div style={PAGE}>
          <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span>{m["design.client.loadFailed"]()}</span>
            <Button size="sm" onClick={() => void reload()}>
              {m["design.client.retry"]()}
            </Button>
          </div>
        </div>
      </>
    );
  }
  const system = read.system;
  if (!system) {
    return (
      <>
        {breadcrumb}
        <div style={PAGE}>
          <p style={MUTED}>{m["design.client.empty"]()}</p>
        </div>
      </>
    );
  }
  return (
    <>
      {breadcrumb}
      <ClientSystemPage
        read={{ ...read, system }}
        onValidate={async () => {
          await host.call("design.validateSystem", { projectId: host.projectId });
          await reload(true);
          host.changed?.();
        }}
        onRequestChange={() => {
          setSent("");
          setAsking(true);
        }}
        onAsk={() => openPanel("koklo")}
        errorText={(error) => host.proposalErrorText(error)}
        m={m}
      />
      <p role="status" className="ko-visually-hidden">
        {sent}
      </p>
      <ChangeDialog
        open={asking}
        subtitle={m["design.client.system"]()}
        note={
          read.agency.name
            ? m["design.change.note"]({ agency: read.agency.name, elide: read.agency.elide })
            : m["design.change.noteNoAgency"]()
        }
        onOpenChange={setAsking}
        onSend={async (text) => {
          await host.call("design.requestSystemChange", { projectId: host.projectId, text });
          setSent(m["design.change.sent"]());
          await reload(true);
        }}
        errorText={(error) => host.proposalErrorText(error)}
        m={m}
      />
    </>
  );
}
