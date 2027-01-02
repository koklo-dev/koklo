import { useModuleHost } from "@koklo/shell";
import { Button, Icon } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import {
  AGENT_CLIENTS,
  type AgentClient,
  type AgentsRead,
  type AuthorizationRead,
  type AuthorizationsRead,
  clientKey,
  commandOf,
  dateOf,
  type Page,
  requestShown,
} from "../../domain/agents.ts";
import type { Messages } from "./agents-screen.tsx";
import { agentNameOf, ConsentDialog } from "./consent.tsx";
import { H1, LEAD } from "./styles.ts";

/** How often the page asks whether an agent called: the dialog shows within this delay. */
export const POLL_MS = 2_000;
/** What the page follows: the requests of the last 10 minutes, the time an agent has to be answered. */
const RECENT_MS = 10 * 60_000;

/**
 * Leaving Koklo for the agent's callback, after the person answered on the page the agent opened: the browser goes
 * back through the API, which hands the agent its code (or the refusal). Tests replace it.
 */
export const browser = { go: (url: string) => window.location.assign(url) };

const COLUMN: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 16,
  maxInlineSize: 760,
};
const STEP: CSSProperties = { display: "flex", flexDirection: "column", gap: 11 };
const STEP_TITLE: CSSProperties = { margin: "4px 0 0 4px", fontSize: 15, fontWeight: 600 };
const CHOICES: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
  gap: 10,
};
const choice = (on: boolean): CSSProperties => ({
  blockSize: 64,
  border: on ? "2px solid var(--ko-text)" : "1px solid var(--ko-border)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontSize: 15,
  fontWeight: on ? 600 : 400,
  cursor: "pointer",
});
const COMMAND: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  minBlockSize: 62,
  boxSizing: "border-box",
  padding: "12px 16px",
  borderRadius: 12,
  background: "var(--ko-sunken)",
};
const CODE: CSSProperties = {
  flex: 1,
  minInlineSize: 0,
  fontFamily: "var(--ko-font-mono)",
  fontSize: 13,
  // One line where it fits; on a phone it wraps rather than scroll a box no keyboard reaches (KO-913).
  overflowWrap: "anywhere",
};
const CARD: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 16,
  minBlockSize: 77,
  boxSizing: "border-box",
  padding: "16px 18px",
  border: "1px solid var(--ko-border)",
  borderRadius: 14,
};
const TEXT: CSSProperties = {
  flex: "1 1 320px",
  margin: 0,
  fontSize: 15,
  lineHeight: 1.5,
  color: "var(--ko-muted)",
};
const FIELD: CSSProperties = {
  flex: "1 1 200px",
  blockSize: 40,
  padding: "0 12px",
  border: "1px solid var(--ko-border)",
  borderRadius: 10,
  background: "transparent",
  color: "var(--ko-text)",
  font: "inherit",
  fontFamily: "var(--ko-font-mono)",
  letterSpacing: "0.08em",
  textTransform: "uppercase",
};
const SPINNER: CSSProperties = {
  borderColor: "var(--ko-muted)",
  borderBlockStartColor: "transparent",
};

/**
 * `agents.authorizations`, asked again every 2 seconds while the page is open: the dialog shows when the person's
 * agent calls (in the window she has open, as on the page the agent opened), and the page follows it to `branché`.
 */
function useAuthorizations(asked: { requestId?: string; userCode?: string }) {
  const { call } = useModuleHost();
  const [read, setRead] = useState<AuthorizationsRead | null>(null);
  const key = JSON.stringify(asked);
  const reload = useCallback(() => {
    call<AuthorizationsRead>("agents.authorizations", JSON.parse(key)).then(
      setRead,
      () => undefined,
    );
  }, [call, key]);
  useEffect(() => {
    reload();
    const timer = setInterval(reload, POLL_MS);
    return () => clearInterval(timer);
  }, [reload]);
  return { read, reload };
}

/** Step 3's card, after the agent called: waiting, connected, refused or lapsed. */
function Outcome({
  request,
  data,
  onAgent,
  onAgain,
  m,
}: {
  request: AuthorizationRead;
  data: AgentsRead;
  onAgent(id: string): void;
  onAgain(): void;
  m: Messages;
}) {
  const name = agentNameOf(m, request);
  if (request.state === "connected" && request.tokenId) {
    const tokenId = request.tokenId;
    return (
      <div style={CARD} role="status">
        <Icon name="check_circle" size={22} style={{ color: "var(--ko-green)", flex: "none" }} />
        <div style={{ flex: "1 1 280px", display: "flex", flexDirection: "column", gap: 2 }}>
          <strong style={{ fontSize: 15 }}>{m["agents.connect.connected"]({ name })}</strong>
          <span style={{ fontSize: 14, color: "var(--ko-muted)" }}>
            {m["agents.connect.connectedLead"]({
              machine: request.machine ?? m["agents.list.noMachine"](),
              role: m["agents.word.role"]({ role: data.you.role ?? "other" }),
            })}
          </span>
        </div>
        <Button variant="primary" onClick={() => onAgent(tokenId)}>
          {m["agents.connect.see"]()}
        </Button>
      </div>
    );
  }
  if (request.state === "refused" || request.state === "expired") {
    return (
      <div style={CARD} role="status">
        <p style={TEXT}>
          {request.state === "refused"
            ? m["agents.connect.refused"]({ name })
            : m["agents.connect.expired"]({ name })}
        </p>
        <Button onClick={onAgain}>{m["agents.connect.again"]()}</Button>
      </div>
    );
  }
  return <Waiting m={m} />;
}

function Waiting({ m }: { m: Messages }) {
  return (
    <div style={CARD} role="status">
      <span aria-hidden="true" className="ko-spinner" style={SPINNER} />
      <span style={{ fontSize: 15, color: "var(--ko-muted)" }}>
        {m["agents.connect.waiting"]()}
      </span>
    </div>
  );
}

/**
 * `Brancher un agent` (boards FinAgentsBrancher, FinAgentsAutoriser, FinAgentsBranche): the person picks her agent,
 * pastes its command, and answers in Koklo when it calls; Koklo then gives the agent its token without anyone seeing
 * it. The same page is where an agent's browser lands (`/authorize/<id>`) and where the code of an agent without a
 * browser is entered (`/device`).
 */
export function ConnectPage({
  data,
  page,
  onAgent,
  m,
}: {
  data: AgentsRead;
  page: Extract<Page, { kind: "connect" | "authorize" | "device" }>;
  onAgent(id: string): void;
  m: Messages;
}) {
  const { call } = useModuleHost();
  const landed = page.kind === "authorize" ? page.id : null;
  const [client, setClient] = useState<AgentClient>(
    page.kind === "device" ? "other" : "claude-code",
  );
  const [typed, setTyped] = useState(page.kind === "device" ? (page.code ?? "") : "");
  const [userCode, setUserCode] = useState(page.kind === "device" ? (page.code ?? "") : "");
  const [pasted, setPasted] = useState(landed !== null);
  const [after, setAfter] = useState(() => Date.now() - RECENT_MS);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const answered = useRef(new Set<string>());
  const { read, reload } = useAuthorizations({
    ...(landed ? { requestId: landed } : {}),
    ...(userCode ? { userCode } : {}),
  });
  const recent = (read?.requests ?? []).filter(
    (request) => request.id === landed || dateOf(request.createdAt).getTime() >= after,
  );
  const shown = requestShown(recent, landed);
  const followed = landed ? shown : recent[0];
  const canConnect = data.you.canConnect && (read?.canConnect ?? true);
  const command = commandOf(client, data.mcpUrl);

  const answer = (request: AuthorizationRead, approve: boolean) => {
    setBusy(true);
    setFailed(false);
    call(approve ? "agents.authorize" : "agents.refuse", {
      requestId: request.id,
      ...(request.flow === "device" && userCode ? { userCode } : {}),
    }).then(
      () => {
        answered.current.add(request.id);
        setBusy(false);
        setPasted(true);
        // The page the agent opened sends the browser back to it, with its code or the refusal.
        if (request.id === landed && request.flow === "code") {
          browser.go(`/api/oauth/continue?request=${encodeURIComponent(request.id)}`);
        }
        reload();
      },
      () => {
        setBusy(false);
        setFailed(true);
        reload();
      },
    );
  };

  const copy = () => {
    void navigator.clipboard?.writeText(command).then(
      () => setCopied(true),
      () => undefined,
    );
  };

  const dialog =
    shown && shown.state === "pending" && !answered.current.has(shown.id) ? shown : undefined;
  const lookedUp = userCode !== "" && read !== null;
  const unknownCode =
    client === "other" && lookedUp && !recent.some((request) => request.flow === "device");

  return (
    <div style={COLUMN}>
      <div style={{ display: "flex", flexDirection: "column", gap: 2, marginBlockEnd: 2 }}>
        <h1 style={H1}>{m["agents.connect.title"]()}</h1>
        <p style={LEAD}>{m["agents.connect.lead"]()}</p>
      </div>
      <fieldset style={{ ...STEP, margin: 0, padding: 0, border: 0 }}>
        <legend style={{ ...STEP_TITLE, padding: 0, marginBlockEnd: 12 }}>
          {m["agents.connect.step1"]()}
        </legend>
        <div style={CHOICES}>
          {AGENT_CLIENTS.map((one) => (
            <button
              key={one}
              type="button"
              aria-pressed={client === one}
              style={choice(client === one)}
              onClick={() => {
                setClient(one);
                setCopied(false);
              }}
            >
              {m["agents.word.client"]({ client: clientKey(one) })}
            </button>
          ))}
        </div>
      </fieldset>
      <section style={STEP} aria-labelledby="agents-connect-2">
        <h2 id="agents-connect-2" style={STEP_TITLE}>
          {m["agents.connect.step2"]()}
        </h2>
        <div style={COMMAND}>
          <code style={CODE}>{command}</code>
          <Button size="sm" onClick={copy} aria-live="polite">
            {copied ? m["agents.connect.copied"]() : m["agents.connect.copy"]()}
          </Button>
        </div>
      </section>
      <section style={{ ...STEP, gap: 10 }} aria-labelledby="agents-connect-3">
        <h2 id="agents-connect-3" style={STEP_TITLE}>
          {m["agents.connect.step3"]()}
        </h2>
        {!canConnect ? (
          <div style={CARD}>
            <p style={TEXT}>{m["agents.error.roleCannotConnect"]()}</p>
          </div>
        ) : followed ? (
          <Outcome
            request={followed}
            data={data}
            onAgent={onAgent}
            onAgain={() => {
              setAfter(Date.now());
              setPasted(false);
            }}
            m={m}
          />
        ) : client === "other" ? (
          <form
            style={CARD}
            onSubmit={(event) => {
              event.preventDefault();
              setUserCode(typed.trim());
              setPasted(true);
            }}
          >
            <p style={{ ...TEXT, flexBasis: "100%" }}>{m["agents.connect.deviceLead"]()}</p>
            <input
              aria-label={m["agents.connect.code"]()}
              placeholder={m["agents.connect.codeExample"]()}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              style={FIELD}
            />
            <Button type="submit" variant="primary" disabled={typed.trim() === ""}>
              {m["agents.connect.check"]()}
            </Button>
            {unknownCode ? (
              <p
                role="alert"
                style={{ ...TEXT, flexBasis: "100%", color: "var(--ko-danger-text)" }}
              >
                {m["agents.connect.unknownCode"]()}
              </p>
            ) : null}
          </form>
        ) : pasted ? (
          <Waiting m={m} />
        ) : (
          <div style={CARD}>
            <p style={TEXT}>{m["agents.connect.authorizeLead"]()}</p>
            <Button variant="primary" onClick={() => setPasted(true)}>
              {m["agents.connect.pasted"]()}
            </Button>
          </div>
        )}
        {failed ? (
          <p role="alert" style={{ margin: 0, fontSize: 14, color: "var(--ko-danger-text)" }}>
            {m["agents.error.requestGone"]()}
          </p>
        ) : null}
      </section>
      {dialog ? (
        <ConsentDialog
          request={dialog}
          data={data}
          canConnect={canConnect}
          busy={busy}
          onAnswer={(approve) => answer(dialog, approve)}
          m={m}
        />
      ) : null}
    </div>
  );
}
