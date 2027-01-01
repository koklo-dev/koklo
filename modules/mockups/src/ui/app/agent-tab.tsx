import { avatarToneOf, initialsOf, KokloTile, useModuleHost, useShell } from "@koklo/shell";
import { Button, Icon, useAnnounce, useFormat } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useId, useRef, useState } from "react";
import type { MockupScreen } from "../../domain/screens.ts";
import type { DrawingRead } from "../../operations/drawings.ts";
import type { Messages } from "./words.ts";

/** The Settings app, whose Agents page makes a personal agent token (KO-709). */
const SETTINGS_APP = "settings";

const H2: CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600, lineHeight: "22px" };
const NOTE: CSSProperties = {
  margin: 0,
  fontSize: 14,
  lineHeight: "20px",
  color: "var(--ko-muted)",
};
const ITEM: CSSProperties = { margin: 0, fontSize: 14, fontWeight: 600, lineHeight: "18px" };
const ITEM_LINE: CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: "17.7px",
  color: "var(--ko-muted)",
};

/** What the Agent tab reads of the screen's sheet (`design.brief`): the charte's steps and the data shown. */
interface BriefView {
  readonly system: {
    readonly state: "proposed" | "accepted" | "validated";
    readonly validated?: { readonly name: string | null; readonly at: string } | null;
  } | null;
  readonly data: {
    readonly from: string;
    readonly fields: readonly string[];
    /** From the Data deliverable (KO-1311): each field the screen shows, typed; absent from an older Koklo. */
    readonly typed?: readonly {
      readonly table: string;
      readonly field: string;
      readonly type: string;
    }[];
    readonly missing?: readonly string[];
  };
}

const FIELDS: CSSProperties = {
  ...ITEM_LINE,
  fontFamily: "var(--ko-font-mono)",
  fontSize: 12,
  overflowWrap: "anywhere",
};

interface TokenView {
  readonly id: string;
  readonly name: string;
  readonly revokedAt: unknown;
}

type Load<T> =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly data: T };

/** A read of the host that follows the project's changes (`onChanged`); `key` undefined reads nothing. */
export function useRead<T>(
  key: string | undefined,
  read: () => Promise<T>,
): Load<T> & { reload(): void } {
  const { onChanged } = useModuleHost();
  const [state, setState] = useState<{ key: string; load: Load<T> }>();
  const latest = useRef(0);
  const reader = useRef(read);
  reader.current = read;
  const reload = useCallback(() => {
    if (key === undefined) return;
    latest.current += 1;
    const mine = latest.current;
    reader.current().then(
      (data) => mine === latest.current && setState({ key, load: { kind: "read", data } }),
      () =>
        mine === latest.current &&
        // What was read stays when a later read fails.
        setState((before) =>
          before?.key === key && before.load.kind === "read"
            ? before
            : { key, load: { kind: "failed" } },
        ),
    );
  }, [key]);
  useEffect(() => reload(), [reload]);
  useEffect(() => (key === undefined ? undefined : onChanged?.(reload)), [onChanged, reload, key]);
  const load = state?.key === key && state ? state.load : ({ kind: "loading" } as const);
  return { ...load, reload };
}

/**
 * The drawing session running on a screen (`mockups.drawings`), read again whenever the project changes: a module event
 * reaches the window when the agent reports a step (KO-804), so the steps arrive without reloading.
 */
export function useDrawing(screenId: string | undefined) {
  const { projectId, call } = useModuleHost();
  const read = useRead(screenId, () =>
    call<{ drawings: DrawingRead[] }>("mockups.drawings", { projectId, screenId }),
  );
  // A read that fails shows no drawing: the tab stays the brief, which can launch one.
  const drawing =
    read.kind === "read"
      ? (read.data.drawings.at(-1) ?? null)
      : read.kind === "failed"
        ? null
        : undefined;
  return { drawing, reload: read.reload };
}

/** `Dessiner avec Koklo` (KO-805) on the window: idle, Koklo drawing a screen, or why it could not. */
export type KokloDraw =
  | { readonly kind: "idle" }
  | { readonly kind: "running"; readonly screen: string; readonly since: string }
  | { readonly kind: "failed"; readonly screen: string; readonly key: string };

/**
 * Koklo draws a screen (`mockups.draw`), or a retouch of it (`mockups.askRetouch`, KO-807): the call lasts as long as Koklo draws (a minute or two), so its state is the
 * window's, not the tab's, which gives way to the drawing card while it runs. A failure keeps its message key: the
 * tab says why in Koklo's words, with the Settings when there is no AI key.
 */
export function useKokloDraw(onChanged: () => void, m: Messages) {
  const { projectId, call, errorOf } = useModuleHost();
  const announce = useAnnounce();
  const [state, setState] = useState<KokloDraw>({ kind: "idle" });
  const said = useRef({ announce, m });
  said.current = { announce, m };
  const changed = useRef(onChanged);
  changed.current = onChanged;
  const draw = useCallback(
    (screen: string, retouch?: { readonly request: string; readonly element: string | null }) => {
      setState({ kind: "running", screen, since: new Date().toISOString() });
      // A retouch Koklo draws from the current revision (KO-807) lasts as long as a drawing.
      const asked = retouch
        ? call<{ drawn: { revision: number } | null }>("mockups.askRetouch", {
            projectId,
            screenId: screen,
            request: retouch.request,
            element: retouch.element,
            drawer: "koklo",
          }).then((out) => ({ revision: out.drawn?.revision ?? 0 }))
        : call<{ revision: number }>("mockups.draw", { projectId, screenId: screen });
      asked.then(
        (drawn) => {
          setState({ kind: "idle" });
          changed.current();
          said.current.announce(
            said.current.m["mockups.koklo.done"]({ id: screen, revision: drawn.revision }),
          );
        },
        (error: unknown) => {
          setState({ kind: "failed", screen, key: errorOf(error)?.key ?? "" });
          changed.current();
        },
      );
    },
    [call, errorOf, projectId],
  );
  return { state, draw };
}

/** Why Koklo could not draw, in its words (no key, the provider refused, too long, the budget, anything else). */
export function kokloFailure(m: Messages, key: string): string {
  switch (key) {
    case "kit.error.agentUnavailable":
      return m["mockups.koklo.noKey"]();
    case "kit.error.agentRefused":
      return m["mockups.koklo.refused"]();
    case "kit.error.agentTooLong":
      return m["mockups.koklo.tooLong"]();
    case "kit.error.aiBudgetReached":
      return m["mockups.koklo.budget"]();
    case "mockups.error.drawingInvalid":
      return m["mockups.koklo.invalid"]();
    default:
      return m["mockups.koklo.failed"]();
  }
}

/** Now, every 30 seconds: "depuis 3 min" moves on, and a session goes silent after 30 minutes. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** How long since `iso`: "moins d’une minute", "3 min", "2 h". */
export function since(m: Messages, iso: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return m["mockups.drawing.lessThanMinute"]();
  if (minutes < 120) return m["mockups.drawing.minutes"]({ count: minutes });
  return m["mockups.drawing.hours"]({ count: Math.floor(minutes / 60) });
}

export const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || null;

/**
 * What the agent reads before drawing (board FinMaquettesADessiner): the charte and who validated it, the features and
 * their criteria, the data of the screen's sheet, the neighbouring screens. Where the Data deliverable gives the fields
 * (KO-1311), `les champs du livrable Données`, each typed in mono under the line, and those Data does not hold.
 */
export function AgentBrief({
  screen,
  client,
  m,
}: {
  screen: MockupScreen;
  client: string;
  m: Messages;
}) {
  const { projectId, call } = useModuleHost();
  const format = useFormat();
  const brief = useRead(screen.id, () =>
    call<BriefView>("design.brief", { projectId, screenId: screen.id }),
  );
  const data = brief.kind === "read" ? brief.data : undefined;
  const system = data?.system;
  let charte: string | undefined;
  if (data) {
    if (!system) charte = m["mockups.agent.charteNone"]();
    else if (system.state === "validated" && system.validated)
      charte = m["mockups.agent.charteValidated"]({
        client: firstName(system.validated.name) ?? client,
        date: format.date(system.validated.at, { day: "numeric", month: "short" }),
      });
    else if (system.state === "proposed") charte = m["mockups.agent.charteProposed"]();
    else charte = m["mockups.agent.charteAccepted"]();
  }
  const items = [
    { id: "charte", title: m["mockups.agent.charte"](), line: charte },
    {
      id: "features",
      title: m["mockups.agent.features"](),
      line:
        screen.features.length > 0
          ? m["mockups.agent.featuresLine"]({ features: screen.features.join(", ") })
          : m["mockups.agent.featuresNone"](),
    },
    {
      id: "data",
      title: m["mockups.agent.data"](),
      line: data
        ? data.data.fields.length === 0
          ? m["mockups.agent.dataNone"]()
          : data.data.from === "data"
            ? m["mockups.agent.dataDeliverable"]()
            : m["mockups.agent.dataScreen"]()
        : undefined,
      fields:
        data?.data.from === "data" && data.data.fields.length > 0
          ? [
              ...(data.data.typed ?? []).map(
                (field) => `${field.table}.${field.field} · ${field.type}`,
              ),
              ...((data.data.missing ?? []).length > 0
                ? [m["mockups.agent.dataMissing"]({ fields: (data.data.missing ?? []).join(", ") })]
                : []),
            ]
          : undefined,
    },
    {
      id: "neighbours",
      title: m["mockups.agent.neighbours"](),
      line: m["mockups.agent.neighboursLine"](),
    },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", marginBlockStart: -2 }}>
      <h2 style={H2}>{m["mockups.agent.title"]()}</h2>
      <p style={{ ...NOTE, marginBlockStart: 5 }}>{m["mockups.agent.reads"]()}</p>
      <ul
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          margin: "15px 0 0",
          padding: 0,
          listStyle: "none",
        }}
      >
        {items.map((item, index) => (
          <li key={item.id} style={{ display: "flex", flexDirection: "column", minBlockSize: 35 }}>
            <span style={ITEM}>{item.title}</span>
            {/* The board sets the lines under the charte a pixel lower than the charte's. */}
            {item.line ? (
              <span style={{ ...ITEM_LINE, marginBlockStart: index > 0 ? 1 : 0 }}>{item.line}</span>
            ) : null}
            {"fields" in item && item.fields
              ? item.fields.map((field) => (
                  <span key={field} style={FIELDS}>
                    {field}
                  </span>
                ))
              : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The bottom of the Agent tab of a screen to draw (board FinMaquettesADessiner): the person's local agents (her agent
 * tokens, KO-709) and `Lancer le dessin`, which opens a drawing session for the one chosen; without a token, how to
 * make one. `Dessiner avec Koklo` (KO-805) has Koklo draw the screen with the organization's AI; when it cannot, the
 * tab says why in Koklo's words, with the Settings when there is no AI key.
 */
export function AgentLaunch({
  screen,
  onStarted,
  koklo,
  onDraw,
  m,
}: {
  screen: MockupScreen;
  onStarted(): void;
  /** Koklo's drawing of this window (KO-805). */
  koklo: KokloDraw;
  /** `Dessiner avec Koklo`. */
  onDraw(): void;
  m: Messages;
}) {
  const { projectId, call, can } = useModuleHost();
  const { openApp } = useShell();
  const select = useId();
  const canWrite = can("design.write");
  const tokens = useRead(canWrite ? "tokens" : undefined, () =>
    call<TokenView[]>("agents.listTokens", {}),
  );
  const live = tokens.kind === "read" ? tokens.data.filter((token) => !token.revokedAt) : [];
  const [chosen, setChosen] = useState<string>();
  const token = live.find((item) => item.id === chosen) ?? live[0];
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!canWrite) return null;
  const kokloBusy = koklo.kind === "running";
  const kokloFailed = koklo.kind === "failed" && koklo.screen === screen.id ? koklo : null;
  const launch = () => {
    if (!token || busy) return;
    setBusy(true);
    setFailed(false);
    call("mockups.startDrawing", { projectId, screenId: screen.id, tokenId: token.id }).then(
      () => {
        setBusy(false);
        onStarted();
      },
      () => {
        setBusy(false);
        setFailed(true);
      },
    );
  };
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <label
        htmlFor={select}
        style={{ fontSize: 13, lineHeight: "18px", color: "var(--ko-muted)" }}
      >
        {m["mockups.agent.local"]()}
      </label>
      {tokens.kind === "failed" ? (
        <p role="alert" style={{ ...NOTE, marginBlockStart: 6 }}>
          {m["mockups.agent.tokensFailed"]()}
        </p>
      ) : tokens.kind === "read" && live.length === 0 ? (
        <>
          <div
            id={select}
            style={{
              boxSizing: "border-box",
              display: "flex",
              alignItems: "center",
              blockSize: 40,
              marginBlockStart: 6,
              paddingInline: 12,
              border: "1px solid var(--ko-border-strong)",
              borderRadius: 10,
              fontSize: 14,
            }}
          >
            {m["mockups.agent.noAgent"]()}
          </div>
          <p style={{ ...ITEM_LINE, marginBlockStart: 8 }}>{m["mockups.agent.noAgentHint"]()}</p>
          <Button
            variant="secondary"
            style={{ marginBlockStart: 10, inlineSize: "100%" }}
            onClick={() => openApp(SETTINGS_APP, "/agents")}
          >
            {m["mockups.agent.openSettings"]()}
          </Button>
        </>
      ) : (
        <>
          <span style={{ position: "relative", display: "flex", marginBlockStart: 7 }}>
            <select
              id={select}
              value={token?.id ?? ""}
              onChange={(event) => setChosen(event.target.value)}
              style={{
                appearance: "none",
                flex: 1,
                minInlineSize: 0,
                blockSize: 40,
                padding: "0 38px 0 12px",
                border: "1px solid var(--ko-border-strong)",
                borderRadius: 10,
                background: "var(--ko-raised)",
                color: "var(--ko-text)",
                font: "inherit",
                fontSize: 14,
              }}
            >
              {live.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <Icon
              name="expand_more"
              size={18}
              style={{
                position: "absolute",
                insetInlineEnd: 12,
                insetBlockStart: 11,
                color: "var(--ko-muted)",
                pointerEvents: "none",
              }}
            />
          </span>
          <Button
            variant="primary"
            aria-busy={busy || undefined}
            onClick={launch}
            style={{ marginBlockStart: 6, blockSize: 40, inlineSize: "100%", fontSize: 15 }}
          >
            {busy ? m["mockups.agent.launching"]() : m["mockups.agent.launch"]()}
          </Button>
          {failed ? (
            <p
              role="alert"
              style={{ ...ITEM_LINE, marginBlockStart: 6, color: "var(--ko-danger-text)" }}
            >
              {m["mockups.agent.failed"]()}
            </p>
          ) : null}
        </>
      )}
      <Button
        variant="quiet"
        className="ko-button--koklo-text"
        aria-busy={kokloBusy || undefined}
        onClick={() => {
          if (!kokloBusy) onDraw();
        }}
        style={{ marginBlockStart: 6, inlineSize: "100%", fontSize: 15 }}
      >
        {kokloBusy ? m["mockups.koklo.drawing"]() : m["mockups.koklo.draw"]()}
      </Button>
      {kokloFailed ? (
        <div role="alert" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <p style={{ ...ITEM_LINE, color: "var(--ko-danger-text)" }}>
            {kokloFailure(m, kokloFailed.key)}
          </p>
          {kokloFailed.key === "kit.error.agentUnavailable" ||
          kokloFailed.key === "kit.error.agentRefused" ? (
            <Button
              variant="secondary"
              size="sm"
              style={{ alignSelf: "flex-start" }}
              onClick={() => openApp(SETTINGS_APP)}
            >
              {m["mockups.koklo.addKey"]()}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** The command that sends the screen: a command, the same in every language. */
const pushCommand = (screen: string) => `koklo design push ${screen}`;

const STEP_ICON = {
  done: { name: "check_circle", color: "var(--ko-green)" },
  current: { name: "progress_activity", color: "var(--ko-text)" },
  // A pale circle, as the board draws a step still to come; its words stay at full contrast (muted, no opacity).
  next: { name: "radio_button_unchecked", color: "var(--ko-border-strong)" },
} as const;

/**
 * The Agent tab while a local agent draws the screen (board FinMaquettesEnCours): who draws, on whose machine and for how
 * long, the steps it reported (done, the current one, those to come), that there is nothing to do, and the command
 * that sends the screen. A session with no step for 30 minutes says the agent stopped answering, with "Relancer" (a new
 * session for the same token) and "Abandonner".
 */
export function DrawingCard({
  drawing,
  onChanged,
  onDraw,
  m,
}: {
  drawing: DrawingRead;
  onChanged(): void;
  /** Koklo draws the screen again ("Relancer" on Koklo's silent session, KO-805). */
  onDraw?(): void;
  m: Messages;
}) {
  const { projectId, call, can } = useModuleHost();
  const title = useId();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const silent = drawing.silent || now - Date.parse(drawing.lastActivityAt) >= 30 * 60_000;
  const person = drawing.startedBy?.name ?? null;
  const agent = drawing.token?.agent || drawing.token?.name || "";
  const act = (operation: string, input: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    call(operation, { projectId, ...input }).then(
      () => {
        setBusy(false);
        onChanged();
      },
      () => {
        setBusy(false);
        setFailed(true);
      },
    );
  };
  const when = since(m, drawing.startedAt, now);
  // Koklo draws with the organization's AI (KO-805): its mark, "Koklo dessine", at whose request, nothing to push.
  const koklo = drawing.drawer === "koklo";
  let heading: string;
  let line: string;
  if (silent) {
    heading = koklo ? m["mockups.koklo.silent"]() : m["mockups.drawing.silent"]();
    line = m["mockups.drawing.silentHint"]({ since: since(m, drawing.lastActivityAt, now) });
  } else if (koklo) {
    heading = m["mockups.koklo.title"]();
    line = person
      ? m["mockups.koklo.where"]({ person: firstName(person) ?? person, since: when })
      : m["mockups.koklo.whereUnknown"]({ since: when });
  } else {
    heading = m["mockups.drawing.title"]({ agent });
    line = person
      ? m["mockups.drawing.where"]({ person: firstName(person) ?? person, since: when })
      : m["mockups.drawing.whereUnknown"]({ since: when });
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", marginBlockStart: -2 }}>
      <section
        aria-labelledby={title}
        data-drawing={silent ? "silent" : "running"}
        data-drawer={drawing.drawer}
        style={{
          display: "flex",
          flexDirection: "column",
          padding: "14px 14px 14px 16px",
          border: "1px solid var(--ko-border)",
          borderRadius: 14,
          background: "var(--ko-raised)",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
          {koklo ? (
            <span style={{ display: "flex", marginBlockStart: 3, flex: "none" }}>
              <KokloTile size={26} letter="k" />
            </span>
          ) : (
            <span
              aria-hidden="true"
              className="ko-shell-avatar"
              data-tone={avatarToneOf(person ?? agent)}
              style={{
                inlineSize: 26,
                blockSize: 26,
                fontSize: 11,
                marginBlockStart: 3,
                flex: "none",
              }}
            >
              {initialsOf(person ?? agent)}
            </span>
          )}
          <div style={{ display: "flex", flexDirection: "column", minInlineSize: 0 }}>
            <h2 id={title} style={{ margin: 0, fontSize: 15, fontWeight: 600, lineHeight: "20px" }}>
              {heading}
            </h2>
            <p style={{ ...ITEM_LINE, lineHeight: "17px", marginBlockStart: 0 }}>{line}</p>
          </div>
        </div>
        {drawing.retouch ? (
          <p
            data-drawing-retouch=""
            style={{ ...NOTE, marginBlockStart: 10, overflowWrap: "anywhere" }}
          >
            {m["mockups.drawing.retouch"]({ request: drawing.retouch.request })}
          </p>
        ) : null}
        {drawing.steps.length === 0 ? (
          <p style={{ ...NOTE, marginBlockStart: 12 }}>
            {koklo ? m["mockups.koklo.waiting"]() : m["mockups.drawing.waiting"]()}
          </p>
        ) : (
          <ol
            aria-label={m["mockups.drawing.steps"]()}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              margin: "9px 0 0",
              padding: 0,
              listStyle: "none",
            }}
          >
            {drawing.steps.map((step, index) => {
              const icon = STEP_ICON[step.state];
              return (
                <li
                  // Two steps may say the same thing.
                  // biome-ignore lint/suspicious/noArrayIndexKey: the steps are the agent's list, in its order.
                  key={index}
                  data-step={step.state}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 9,
                    fontSize: 14,
                    lineHeight: "21px",
                    fontWeight: step.state === "current" ? 600 : 400,
                    color: step.state === "next" ? "var(--ko-muted)" : "var(--ko-text)",
                  }}
                >
                  <Icon name={icon.name} size={17} style={{ flex: "none", color: icon.color }} />
                  <span style={{ minInlineSize: 0, overflowWrap: "anywhere" }}>
                    <span className="ko-visually-hidden">
                      {step.state === "done"
                        ? m["mockups.drawing.stepDone"]()
                        : step.state === "current"
                          ? m["mockups.drawing.stepCurrent"]()
                          : m["mockups.drawing.stepNext"]()}
                      {" : "}
                    </span>
                    {step.label}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        {silent && can("design.write") ? (
          <div style={{ display: "flex", gap: 8, marginBlockStart: 14 }}>
            <Button
              variant="primary"
              size="sm"
              aria-busy={busy || undefined}
              onClick={() => {
                if (koklo) onDraw?.();
                else if (drawing.token) {
                  act("mockups.startDrawing", {
                    screenId: drawing.screen,
                    tokenId: drawing.token.id,
                  });
                }
              }}
            >
              {m["mockups.drawing.relaunch"]()}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              aria-busy={busy || undefined}
              onClick={() => act("mockups.abandonDrawing", { drawingId: drawing.id })}
            >
              {m["mockups.drawing.abandon"]()}
            </Button>
          </div>
        ) : null}
        {failed ? (
          <p
            role="alert"
            style={{ ...ITEM_LINE, marginBlockStart: 8, color: "var(--ko-danger-text)" }}
          >
            {m["mockups.drawing.actionFailed"]()}
          </p>
        ) : null}
      </section>
      <p style={{ ...NOTE, marginBlockStart: 14, lineHeight: "21px" }}>
        {koklo ? m["mockups.koklo.nothing"]() : m["mockups.drawing.nothing"]()}
      </p>
      {koklo ? null : (
        <code
          style={{
            alignSelf: "flex-start",
            marginBlockStart: 14,
            padding: "7px 10px 6px",
            borderRadius: 6,
            background: "light-dark(#f8f8fa, var(--ko-hover))",
            fontFamily: "var(--ko-font-mono)",
            fontSize: 13,
            lineHeight: "18px",
            color: "var(--ko-text)",
          }}
        >
          {pushCommand(drawing.screen)}
        </code>
      )}
    </div>
  );
}
