import { useModuleHost } from "@koklo/shell";
import { Button, Icon, useAnnounce } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useId, useState } from "react";
import type { MockupScreen, SupportId } from "../../domain/screens.ts";
import type { MockupRead } from "../../operations/mockup.ts";
import type { KeyedElement } from "../render/layout.ts";
import { type KokloDraw, useRead } from "./agent-tab.tsx";
import type { Messages } from "./words.ts";

type Mockup = NonNullable<MockupRead["mockup"]>;

const H2: CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600, lineHeight: "20px" };
const LINE: CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: "18px",
  color: "var(--ko-muted)",
};
/** A field's label, 11 px under the field above it (board FinMaquettesRetouche). */
const LABEL: CSSProperties = { ...LINE, display: "block", marginBlockStart: 10 };
const FIELD: CSSProperties = {
  boxSizing: "border-box",
  display: "block",
  inlineSize: "100%",
  blockSize: 38,
  marginBlockStart: 6,
  paddingInline: 12,
  // The text sits a pixel above the middle, as the board sets it.
  paddingBlock: "0 2px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 10,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 14,
};
const ERROR: CSSProperties = { ...LINE, marginBlockStart: 6, color: "var(--ko-danger-text)" };

/** What an element is, in the team's words, from its tag: a button, a field, a link, a title, a text, an image. */
function kindOf(m: Messages, tag: string): string {
  if (tag === "button") return m["mockups.retouch.kindButton"]();
  if (tag === "input" || tag === "textarea" || tag === "select")
    return m["mockups.retouch.kindField"]();
  if (tag === "a") return m["mockups.retouch.kindLink"]();
  if (/^h[1-6]$/.test(tag)) return m["mockups.retouch.kindTitle"]();
  if (tag === "img" || tag === "svg" || tag === "picture") return m["mockups.retouch.kindImage"]();
  if (tag === "ul" || tag === "ol" || tag === "dl") return m["mockups.retouch.kindList"]();
  if (["p", "span", "label", "strong", "em", "small", "li", "dt", "dd", "b", "i"].includes(tag)) {
    return m["mockups.retouch.kindText"]();
  }
  return m["mockups.retouch.kindBlock"]();
}

/** An element's name: `Bouton « Continuer vers le paiement »`, or its key when it says nothing. */
export function elementName(m: Messages, element: KeyedElement): string {
  return m["mockups.retouch.name"]({
    kind: kindOf(m, element.tag),
    text: element.label || element.key,
  });
}

/** A support in a sentence ("téléphone"). */
function supportWord(m: Messages, id: SupportId): string {
  if (id === "phone") return m["mockups.koklo.supportPhone"]();
  if (id === "desktop") return m["mockups.koklo.supportDesktop"]();
  return m["mockups.koklo.supportTablet"]();
}

/** A refusal in the module's words, when it carries one of its keys; else `fallback`. */
function refusalOf(
  m: Messages,
  error: { readonly key: string; readonly params: Readonly<Record<string, unknown>> } | undefined,
  fallback: string,
): string {
  const key = error?.key ?? "";
  const word = (m as unknown as Record<string, ((params: unknown) => string) | undefined>)[key];
  return key.startsWith("mockups.error.") && word ? word(error?.params ?? {}) : fallback;
}

/** The margin as the field writes it, `24 px`; a number alone, or with `px`, reads back. */
const marginOf = (value: string): number | null => {
  const found = /^\s*(\d{1,3})\s*(?:px)?\s*$/i.exec(value);
  const px = found ? Number(found[1]) : Number.NaN;
  return Number.isInteger(px) && px >= 0 && px <= 400 ? px : null;
};

interface SystemView {
  readonly system: { readonly components: readonly { readonly name: string }[] } | null;
}

/**
 * The manual part of the Retouche tab (board FinMaquettesRetouche), for the element selected on the canvas: its text,
 * the charte's component it is drawn as, its margin above on the support shown. `Enregistrer la retouche` appears once
 * a field changed and saves a new revision (`mockups.retouch`): the text and the component on every support that holds
 * the element, the margin on the support shown.
 */
function ElementForm({
  screen,
  revision,
  element,
  holding,
  support,
  drawn,
  onSaved,
  m,
}: {
  screen: MockupScreen;
  revision: number;
  element: KeyedElement;
  holding: readonly SupportId[];
  support: SupportId;
  drawn: readonly SupportId[];
  onSaved(): void;
  m: Messages;
}) {
  const { projectId, call, errorOf } = useModuleHost();
  const announce = useAnnounce();
  const ids = { text: useId(), component: useId(), margin: useId() };
  const system = useRead("system", () => call<SystemView>("design.system", { projectId }));
  const components =
    system.kind === "read" ? (system.data.system?.components.map((item) => item.name) ?? []) : [];
  const [text, setText] = useState(element.text ?? "");
  const [component, setComponent] = useState(element.component ?? "");
  const [margin, setMargin] = useState(
    m["mockups.retouch.marginValue"]({ px: element.marginAbove }),
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const px = marginOf(margin);
  const changed = {
    text: element.text !== null && text !== element.text,
    component: component !== (element.component ?? ""),
    margin: px !== null && px !== element.marginAbove,
  };
  const dirty = changed.text || changed.component || changed.margin;
  const onlyOn = drawn.length > 1 && holding.length === 1 ? holding[0] : undefined;
  const save = () => {
    if (busy || !dirty || (margin.trim() !== "" && px === null)) return;
    setBusy(true);
    setFailed(null);
    call<{ revision: number }>("mockups.retouch", {
      projectId,
      screenId: screen.id,
      element: element.key,
      revision,
      ...(changed.text ? { text } : {}),
      ...(changed.component ? { component: component || null } : {}),
      ...(changed.margin ? { marginAbove: px, support } : {}),
    }).then(
      (out) => {
        setBusy(false);
        announce(m["mockups.retouch.saved"]({ revision: out.revision, id: screen.id }));
        onSaved();
      },
      (error: unknown) => {
        setBusy(false);
        setFailed(refusalOf(m, errorOf(error), m["mockups.retouch.failed"]()));
      },
    );
  };
  // The component the element names, though the charte no longer holds it, stays in the list.
  const options = [
    ...components,
    ...(element.component && !components.includes(element.component) ? [element.component] : []),
  ];
  return (
    <div
      data-retouch="element"
      style={{ display: "flex", flexDirection: "column", marginBlockStart: -1 }}
    >
      <h2 style={H2}>{elementName(m, element)}</h2>
      <p style={{ ...LINE, marginBlockStart: 4 }}>{m["mockups.retouch.selected"]()}</p>
      {onlyOn ? (
        <p data-retouch="only-on" style={{ ...LINE, marginBlockStart: 6 }}>
          {m["mockups.retouch.onlyOn"]({ support: supportWord(m, onlyOn) })}
        </p>
      ) : null}
      {element.text !== null ? (
        <>
          <label htmlFor={ids.text} style={{ ...LABEL, marginBlockStart: 15 }}>
            {m["mockups.retouch.text"]()}
          </label>
          <input
            id={ids.text}
            value={text}
            maxLength={500}
            onChange={(event) => setText(event.target.value)}
            style={FIELD}
          />
        </>
      ) : null}
      <label
        htmlFor={ids.component}
        style={element.text !== null ? LABEL : { ...LABEL, marginBlockStart: 15 }}
      >
        {m["mockups.retouch.component"]()}
      </label>
      <span style={{ position: "relative", display: "flex" }}>
        <select
          id={ids.component}
          value={component}
          onChange={(event) => setComponent(event.target.value)}
          style={{ ...FIELD, marginBlockStart: 5, appearance: "none", paddingInlineEnd: 36 }}
        >
          <option value="">{m["mockups.retouch.componentNone"]()}</option>
          {options.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <Icon
          name="expand_more"
          size={18}
          style={{
            position: "absolute",
            insetInlineEnd: 12,
            insetBlockStart: 14,
            color: "var(--ko-muted)",
            pointerEvents: "none",
          }}
        />
      </span>
      <label htmlFor={ids.margin} style={LABEL}>
        {m["mockups.retouch.margin"]()}
      </label>
      <input
        id={ids.margin}
        value={margin}
        inputMode="numeric"
        aria-invalid={px === null || undefined}
        aria-describedby={px === null ? `${ids.margin}-error` : undefined}
        onChange={(event) => setMargin(event.target.value)}
        onBlur={() => {
          if (px !== null) setMargin(m["mockups.retouch.marginValue"]({ px }));
        }}
        style={FIELD}
      />
      {px === null ? (
        <p id={`${ids.margin}-error`} style={ERROR}>
          {m["mockups.retouch.marginInvalid"]()}
        </p>
      ) : null}
      {dirty ? (
        <Button
          variant="secondary"
          aria-busy={busy || undefined}
          disabled={px === null}
          onClick={save}
          style={{ marginBlockStart: 12, blockSize: 38, inlineSize: "100%" }}
        >
          {busy ? m["mockups.retouch.saving"]() : m["mockups.retouch.save"]()}
        </Button>
      ) : null}
      {failed ? (
        <p role="alert" style={ERROR}>
          {failed}
        </p>
      ) : null}
    </div>
  );
}

interface TokenView {
  readonly id: string;
  readonly name: string;
  readonly revokedAt: unknown;
}

const KOKLO = "koklo";

/**
 * The agent's part of the Retouche tab (board FinMaquettesRetouche): the person describes the retouch, picks who does
 * it (one of her local agents, or Koklo) and sends it (`mockups.askRetouch`): a drawing session with the request,
 * starting from the current revision, which the Agent tab then follows. The agent chosen first is the one that drew
 * the current revision when it is hers (or Koklo), else her first agent, else Koklo.
 */
function AskAgent({
  screen,
  client,
  mockup,
  element,
  koklo,
  onKoklo,
  onAsked,
  m,
}: {
  screen: MockupScreen;
  client: string;
  mockup: Mockup;
  element: KeyedElement | null;
  koklo: KokloDraw;
  onKoklo(request: string, element: string | null): void;
  onAsked(): void;
  m: Messages;
}) {
  const { projectId, call, errorOf } = useModuleHost();
  const announce = useAnnounce();
  const ids = { request: useId(), agent: useId() };
  const tokens = useRead("tokens", () => call<TokenView[]>("agents.listTokens", {}));
  const live = tokens.kind === "read" ? tokens.data.filter((token) => !token.revokedAt) : [];
  const drewIt =
    mockup.drawnBy.kind === "koklo"
      ? KOKLO
      : live.find((token) => mockup.drawnBy.kind === "agent" && token.name === mockup.drawnBy.name)
          ?.id;
  const [chosen, setChosen] = useState<string>();
  const agent =
    chosen && (chosen === KOKLO || live.some((token) => token.id === chosen))
      ? chosen
      : (drewIt ?? live[0]?.id ?? KOKLO);
  const [request, setRequest] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const kokloBusy = koklo.kind === "running";
  const send = () => {
    const words = request.trim();
    if (!words || busy || kokloBusy) return;
    setFailed(null);
    if (agent === KOKLO) {
      onKoklo(words, element?.key ?? null);
      setRequest("");
      return;
    }
    setBusy(true);
    call("mockups.askRetouch", {
      projectId,
      screenId: screen.id,
      request: words,
      element: element?.key ?? null,
      drawer: "agent",
      tokenId: agent,
    }).then(
      () => {
        setBusy(false);
        setRequest("");
        const name = live.find((token) => token.id === agent)?.name ?? "";
        announce(m["mockups.retouch.sent"]({ agent: name }));
        onAsked();
      },
      (error: unknown) => {
        setBusy(false);
        setFailed(refusalOf(m, errorOf(error), m["mockups.retouch.sendFailed"]()));
      },
    );
  };
  return (
    <div data-retouch="agent" style={{ display: "flex", flexDirection: "column" }}>
      <label htmlFor={ids.request} style={{ ...LABEL, marginBlockStart: 14 }}>
        {element ? m["mockups.retouch.ask"]() : m["mockups.retouch.askAlone"]()}
      </label>
      <textarea
        id={ids.request}
        value={request}
        maxLength={600}
        placeholder={m["mockups.retouch.placeholder"]()}
        onChange={(event) => setRequest(event.target.value)}
        style={{
          ...FIELD,
          blockSize: 83,
          marginBlockStart: 7,
          paddingBlock: "10px 8px",
          lineHeight: "20px",
          resize: "none",
        }}
      />
      <Button
        variant="primary"
        aria-busy={busy || kokloBusy || undefined}
        onClick={send}
        style={{
          marginBlockStart: 14,
          blockSize: 40,
          inlineSize: "100%",
          borderRadius: 20,
          fontSize: 15,
        }}
      >
        {busy ? m["mockups.retouch.sending"]() : m["mockups.retouch.send"]()}
      </Button>
      {failed ? (
        <p role="alert" style={ERROR}>
          {failed}
        </p>
      ) : null}
      <p style={{ ...LINE, marginBlockStart: 14, lineHeight: "19px" }}>
        {m["mockups.retouch.note"]({ client })}
      </p>
      <label htmlFor={ids.agent} style={{ ...LINE, marginBlockStart: 14 }}>
        {m["mockups.retouch.agent"]()}
      </label>
      <span style={{ position: "relative", display: "flex" }}>
        <select
          id={ids.agent}
          value={agent}
          onChange={(event) => setChosen(event.target.value)}
          style={{
            ...FIELD,
            blockSize: 34,
            fontSize: 13,
            appearance: "none",
            paddingInlineEnd: 34,
          }}
        >
          {live.map((token) => (
            <option key={token.id} value={token.id}>
              {token.name}
            </option>
          ))}
          <option value={KOKLO}>{m["mockups.retouch.koklo"]()}</option>
        </select>
        <Icon
          name="expand_more"
          size={18}
          style={{
            position: "absolute",
            insetInlineEnd: 10,
            insetBlockStart: 14,
            color: "var(--ko-muted)",
            pointerEvents: "none",
          }}
        />
      </span>
    </div>
  );
}

/**
 * The Retouche tab (KO-807, board FinMaquettesRetouche): with nothing selected, `Touchez un élément de la maquette`;
 * with an element selected on the canvas, its name and its fields; then the retouch described to the agent. Only
 * `design.write` retouches; a screen not drawn has nothing to retouch.
 */
export function RetouchTab({
  screen,
  client,
  mockup,
  element,
  holding,
  support,
  koklo,
  onKoklo,
  onSaved,
  onAsked,
  m,
}: {
  screen: MockupScreen;
  client: string;
  mockup: Mockup;
  /** The element selected, as the support shown lays it out (else another support that holds it); null for none. */
  element: KeyedElement | null;
  /** The supports whose page holds the selected element. */
  holding: readonly SupportId[];
  support: SupportId;
  koklo: KokloDraw;
  onKoklo(request: string, element: string | null): void;
  onSaved(): void;
  onAsked(): void;
  m: Messages;
}): ReactNode {
  const { can } = useModuleHost();
  if (!can("design.write")) {
    return (
      <p style={{ ...LINE, fontSize: 14, lineHeight: "20px" }}>{m["mockups.retouch.nothing"]()}</p>
    );
  }
  const drawn = mockup.documents.map((item) => item.support);
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {element ? (
        <ElementForm
          // A new revision, another element or support: the fields start again from what the page says.
          key={`${element.key}@${mockup.revision}@${support}`}
          screen={screen}
          revision={mockup.revision}
          element={element}
          holding={holding}
          support={support}
          drawn={drawn}
          onSaved={onSaved}
          m={m}
        />
      ) : (
        <p data-retouch="nothing" style={{ ...LINE, fontSize: 14, lineHeight: "20px" }}>
          {m["mockups.retouch.nothing"]()}
        </p>
      )}
      <AskAgent
        screen={screen}
        client={client}
        mockup={mockup}
        element={element}
        koklo={koklo}
        onKoklo={onKoklo}
        onAsked={onAsked}
        m={m}
      />
    </div>
  );
}
