import { AppTile, Button, Icon, Modal } from "@koklo/ui";
import type { CSSProperties } from "react";
import {
  AGENT_RIGHTS,
  type AgentsRead,
  type AuthorizationRead,
  clientKey,
  dateOf,
  HUMAN_ONLY,
} from "../../domain/agents.ts";
import type { Messages } from "./agents-screen.tsx";
import { LABEL } from "./styles.ts";

const BOX: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 6,
  marginBlockStart: 22,
  padding: "16px 16px 12px",
  borderRadius: 14,
  background: "var(--ko-sunken)",
  textAlign: "start",
};
const LIST: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 7,
  margin: "4px 0 10px",
  padding: 0,
  listStyle: "none",
};
const LINE: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: 10,
  fontSize: 15,
  lineHeight: "21px",
};
const NOTE: CSSProperties = {
  margin: "22px 24px 0",
  fontSize: 13,
  lineHeight: "19px",
  color: "var(--ko-muted)",
  textAlign: "center",
};
const ACTIONS: CSSProperties = {
  display: "flex",
  justifyContent: "flex-end",
  gap: 10,
  marginBlockStart: 18,
};

/** The product's own name, else the one the agent gave itself. */
export function agentNameOf(m: Messages, request: Pick<AuthorizationRead, "client" | "name">) {
  return request.client === "other"
    ? request.name
    : m["agents.word.client"]({ client: clientKey(request.client) });
}

/** `Depuis le MacBook Pro d’Awa · Paris · à l’instant`: what is known of where and when it asked. */
function fromOf(m: Messages, request: AuthorizationRead, now: Date): string {
  const minutes = Math.floor((now.getTime() - dateOf(request.createdAt).getTime()) / 60_000);
  return [
    request.machine ? m["agents.consent.from"]({ machine: request.machine }) : null,
    request.place,
    minutes < 1 ? m["agents.consent.now"]() : m["agents.consent.minutes"]({ minutes }),
  ]
    .filter(Boolean)
    .join(" · ");
}

function Lines({ items, can }: { items: readonly string[]; can: boolean }) {
  return (
    <ul style={LIST}>
      {items.map((item) => (
        <li key={item} style={LINE}>
          <Icon
            name={can ? "check" : "block"}
            size={18}
            style={{
              flex: "none",
              marginBlockStart: 1,
              color: can ? "var(--ko-green)" : "var(--ko-danger-text)",
            }}
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * `Claude Code veut se brancher à Koklo` (board FinAgentsAutoriser): who asks, from where, what the person's role will
 * let it do and what it never will, then `Refuser` / `Autoriser`. The token is never shown: the agent gets it itself.
 * A role of the client side reads that it connects no agent, and can only refuse.
 */
export function ConsentDialog({
  request,
  data,
  canConnect,
  busy,
  onAnswer,
  m,
}: {
  request: AuthorizationRead;
  data: AgentsRead;
  canConnect: boolean;
  busy: boolean;
  onAnswer(approve: boolean): void;
  m: Messages;
}) {
  const rights = AGENT_RIGHTS.filter((right) => data.you.rights.includes(right));
  return (
    <Modal
      open
      onOpenChange={(open) => !open && !busy && onAnswer(false)}
      stacked
      width={520}
      tile={<AppTile color="cyan" icon="smart_toy" size={56} />}
      title={m["agents.consent.title"]({ name: agentNameOf(m, request) })}
      subtitle={fromOf(m, request, new Date())}
      closeLabel={m["agents.consent.refuse"]()}
    >
      {canConnect ? (
        <div style={BOX}>
          <h3 style={LABEL}>{m["agents.consent.can"]()}</h3>
          <Lines items={rights.map((right) => m[`agents.right.${right}`]())} can />
          <h3 style={LABEL}>{m["agents.consent.never"]()}</h3>
          <Lines items={HUMAN_ONLY.map((item) => m[`agents.humanOnly.${item}`]())} can={false} />
        </div>
      ) : (
        <p role="alert" style={{ ...NOTE, color: "var(--ko-danger-text)" }}>
          {m["agents.error.roleCannotConnect"]()}
        </p>
      )}
      {canConnect ? <p style={NOTE}>{m["agents.consent.note"]()}</p> : null}
      <div style={ACTIONS}>
        <Button disabled={busy} onClick={() => onAnswer(false)}>
          {m["agents.consent.refuse"]()}
        </Button>
        {canConnect ? (
          <Button variant="primary" disabled={busy} onClick={() => onAnswer(true)}>
            {m["agents.consent.authorize"]()}
          </Button>
        ) : null}
      </div>
    </Modal>
  );
}
