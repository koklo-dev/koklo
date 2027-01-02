import type { bindMessages } from "@koklo/kit";
import { avatarToneOf, initialsOf, readOf, useModuleHost } from "@koklo/shell";
import { SkeletonList, useFormat } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import type { AgentClient } from "../../domain/session.ts";
import type { ticketsMessages } from "../../messages.ts";
import type { SessionRead } from "../../operations/session.ts";
import { LEAD } from "./styles.ts";

type Messages = ReturnType<typeof bindMessages<typeof ticketsMessages>>;

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly data: SessionRead };

/** `tickets.session`, once its tab is open, read again when something changed: a reported step adds its row live. */
function useSession(key: string, open: boolean) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<SessionRead>("tickets.session", { projectId, ticket: key }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      () =>
        mine === latest.current &&
        setState((before) => (before.kind === "read" ? before : { kind: "failed" })),
    );
  }, [read, projectId, key]);
  useEffect(() => {
    if (open) reload();
  }, [open, reload]);
  useEffect(() => (open ? onChanged?.(reload) : undefined), [open, onChanged, reload]);
  return state;
}

/** Claude Code, Codex, Cursor: the products' own names; another agent is said without one. */
export const CLIENT_NAMES: Record<AgentClient, string | null> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  cursor: "Cursor",
  other: null,
};

const ROLE_WORDS = {
  owner: "tickets.role.owner",
  admin: "tickets.role.admin",
  dev: "tickets.role.dev",
  designer: "tickets.role.designer",
} as const;

const MUTED: CSSProperties = { color: "var(--ko-muted)" };
const BOX: CSSProperties = {
  margin: 0,
  padding: 0,
  listStyle: "none",
  border: "1px solid var(--ko-border)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  overflow: "hidden",
};
const AGENT_CARD: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  alignItems: "center",
  gap: 12,
  minBlockSize: 68,
  padding: "12px 16px",
  border: "1px solid var(--ko-border)",
  borderRadius: 12,
  background: "var(--ko-raised)",
};
const STEP: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  alignItems: "center",
  gap: 16,
  minBlockSize: 44,
  padding: "8px 18px",
  fontSize: 15,
  lineHeight: "20px",
};

const firstName = (name: string) => name.split(" ")[0] ?? name;

/**
 * `Session` (KO-906, board FinTicketsSession): the agent that took the ticket, `Agent de Moussa · Claude Code, branché
 * par MCP`, the rights it acts with and the rule that it never merges; then its steps with their time, the latest last,
 * and when the session ended. `Aucun agent n’a encore pris ce ticket.` before any agent took it.
 */
export function SessionTab({ ticket, open, m }: { ticket: string; open: boolean; m: Messages }) {
  const state = useSession(ticket, open);
  const format = useFormat();
  if (state.kind === "loading") {
    return <SkeletonList label={m["tickets.load.loading"]()} rows={3} />;
  }
  if (state.kind === "failed") {
    return (
      <p role="alert" style={LEAD}>
        {m["tickets.session.failed"]()}
      </p>
    );
  }
  const session = state.data.session;
  if (!session) return <p style={LEAD}>{m["tickets.session.none"]()}</p>;
  const name = session.person.name ? firstName(session.person.name) : "";
  const client = CLIENT_NAMES[session.client];
  const role = session.person.role;
  const time = (at: string) => format.time(at, { hour: "2-digit", minute: "2-digit" });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBlockStart: 2 }}>
      <div style={AGENT_CARD}>
        <span
          aria-hidden="true"
          className="ko-shell-avatar"
          data-tone={avatarToneOf(session.person.name ?? session.person.id)}
          style={{ inlineSize: 32, blockSize: 32, fontSize: 12, flex: "none" }}
        >
          {session.person.name ? initialsOf(session.person.name) : ""}
        </span>
        <div style={{ minInlineSize: 0 }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 600, lineHeight: "20px" }}>
            {client
              ? m["tickets.session.agent"]({ name, client })
              : m["tickets.session.agentOther"]({ name })}
          </p>
          <p style={{ margin: 0, fontSize: 14, lineHeight: "18px", ...MUTED }}>
            {role && role in ROLE_WORDS
              ? m["tickets.session.rights"]({
                  name,
                  role: m[ROLE_WORDS[role as keyof typeof ROLE_WORDS]](),
                })
              : m["tickets.session.rightsNoRole"]({ name })}
          </p>
        </div>
      </div>
      {session.steps.length === 0 ? (
        <p style={LEAD}>{m["tickets.session.noSteps"]()}</p>
      ) : (
        <ol aria-label={m["tickets.session.steps"]()} style={BOX}>
          {session.steps.map((step, index) => (
            <li
              key={step.id}
              data-source={step.source}
              style={
                // The board draws the first row's text a pixel lower than the others'.
                index === 0
                  ? { ...STEP, paddingBlock: "9px 7px" }
                  : { ...STEP, borderBlockStart: "1px solid var(--ko-border)" }
              }
            >
              <time
                dateTime={step.at}
                style={{
                  flex: "0 0 62px",
                  fontSize: 15,
                  fontVariantNumeric: "tabular-nums",
                  ...MUTED,
                }}
              >
                {time(step.at)}
              </time>
              <span style={{ flex: 1, minInlineSize: 0, overflowWrap: "anywhere" }}>
                {step.text}
              </span>
            </li>
          ))}
        </ol>
      )}
      {session.endedAt ? (
        <p style={{ ...LEAD, fontSize: 14 }}>
          {m["tickets.session.ended"]({ time: time(session.endedAt) })}
        </p>
      ) : null}
    </div>
  );
}
