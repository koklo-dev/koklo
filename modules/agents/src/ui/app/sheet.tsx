import type { Formatter } from "@koklo/kit/format";
import { readOf, useModuleHost, useShell } from "@koklo/shell";
import {
  Button,
  ConfirmDialog,
  Icon,
  IconButton,
  SkeletonList,
  Table,
  type TableColumn,
  useFormat,
} from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import {
  type ActivityRead,
  type AgentActionRead,
  type AgentSheetRead,
  clientKey,
  dateOf,
  firstNameOf,
  HUMAN_ONLY,
} from "../../domain/agents.ts";
import { type Messages, TICKETS_APP } from "./agents-screen.tsx";
import { dayOf, Person, timeOf } from "./list.tsx";
import { BOX, DANGER_LINK, dot, H1, LABEL, LEAD, MUTED, PLAIN_LINK, SMALL } from "./styles.ts";

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "gone" }
  | { readonly kind: "read"; readonly data: AgentSheetRead };

/** `agents.get`, read again when the project changed and after the sheet's own actions. */
function useAgent(agentId: string) {
  const host = useModuleHost();
  const { onChanged, errorOf } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<AgentSheetRead>("agents.get", { agentId }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      (error: unknown) => {
        if (mine !== latest.current) return;
        // Unplugged, or never one of the team's: the sheet says so and leads back to the list.
        const gone = errorOf(error)?.key === "agents.error.notFound";
        setState((before) =>
          gone ? { kind: "gone" } : before.kind === "read" ? before : { kind: "failed" },
        );
      },
    );
  }, [read, errorOf, agentId]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}

const ROW: CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: 12,
  padding: "11px 18px",
  fontSize: 15,
  lineHeight: "21px",
};
const LIST: CSSProperties = { ...BOX, margin: 0, padding: 0, listStyle: "none" };
/** One of the two columns of rights, side by side, one under the other in a narrow window. */
const COLUMN: CSSProperties = { flex: "1 1 300px", minInlineSize: 0 };
const SECTION: CSSProperties = { display: "flex", flexDirection: "column", gap: 10 };

/** A list of rights, one a line: green checks for what it can do, red signs for what it never will. */
function Rights({ label, items, can }: { label: string; items: readonly string[]; can: boolean }) {
  return (
    <section aria-label={label} style={SECTION}>
      <h2 style={LABEL}>{label}</h2>
      <ul style={LIST}>
        {items.map((item, index) => (
          <li
            key={item}
            style={index === 0 ? ROW : { ...ROW, borderBlockStart: "1px solid var(--ko-border)" }}
          >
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
    </section>
  );
}

/** When an action happened: `Aujourd’hui 10 h 42`, `Hier 18 h 40`, else its date and time. */
function whenOf(m: Messages, format: Formatter, at: string): string {
  const when = new Date(at);
  const time = timeOf(m, format, when);
  const day = dayOf(format, when);
  if (day === "today") return m["agents.actions.today"]({ time });
  if (day === "yesterday") return m["agents.actions.yesterday"]({ time });
  return `${format.date(when, { day: "numeric", month: "short" })} ${time}`;
}

/** The agent's latest actions (KO-911's table, five rows here): when, which agent, what it did, where. */
function Actions({ agent, m }: { agent: AgentSheetRead; m: Messages }) {
  const format = useFormat();
  const by = m["agents.actions.by"]({
    client: m["agents.word.client"]({ client: clientKey(agent.client) }),
    name: firstNameOf(agent.person.name),
  });
  const columns: TableColumn<AgentActionRead>[] = [
    {
      id: "when",
      header: <span>{m["agents.actions.when"]()}</span>,
      width: "21%",
      cell: (action) => (
        <span style={{ fontSize: 14, ...MUTED }}>{whenOf(m, format, action.occurredAt)}</span>
      ),
    },
    {
      id: "agent",
      header: <span>{m["agents.actions.agent"]()}</span>,
      width: "21%",
      cell: () => <span style={{ fontSize: 14 }}>{by}</span>,
    },
    {
      id: "what",
      header: <span>{m["agents.actions.what"]()}</span>,
      width: "36%",
      cell: (action) => <span style={{ fontSize: 15, fontWeight: 600 }}>{action.text}</span>,
    },
    {
      id: "where",
      header: <span>{m["agents.actions.where"]()}</span>,
      cell: (action) => <span style={{ fontSize: 14, ...MUTED }}>{action.where ?? ""}</span>,
    },
    {
      id: "open",
      header: <span className="ko-visually-hidden">{m["agents.list.open"]()}</span>,
      width: "50px",
      cell: () => <Icon name="chevron_right" size={20} directional className="ko-table__chevron" />,
    },
  ];
  const title = m["agents.actions.title"]();
  return (
    <section aria-label={title} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={LABEL}>{title}</h2>
        {/* The whole log is KO-911's page: shown, it opens nothing yet. */}
        <button
          type="button"
          aria-disabled="true"
          title={m["agents.word.soon"]()}
          style={PLAIN_LINK}
        >
          {m["agents.actions.all"]()}
          <Icon name="chevron_right" size={18} directional />
        </button>
      </div>
      {agent.actions.length === 0 ? (
        <p style={SMALL}>{m["agents.actions.empty"]()}</p>
      ) : (
        <Table<AgentActionRead>
          className="ko-table--list ko-table--stack"
          label={m["agents.actions.label"]()}
          rows={agent.actions}
          rowKey={(action) => action.id}
          columns={columns}
        />
      )}
    </section>
  );
}

/** What it does now (boards FinAgentsFiche, FinAgentsPause): at work on a ticket, paused, or free. */
function Status({
  agent,
  activity,
  m,
}: {
  agent: AgentSheetRead;
  activity: ActivityRead | null;
  m: Messages;
}) {
  const format = useFormat();
  const { openApp, hasApp } = useShell();
  const paused = agent.paused !== null;
  const working = !paused && activity !== null;
  const last = agent.lastUsedAt
    ? m["agents.sheet.last"]({
        when: format.relative(dateOf(agent.lastUsedAt), { style: "short" }),
      })
    : m["agents.sheet.never"]();
  return (
    <div
      style={{
        ...BOX,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        padding: "20px 20px 16px",
      }}
    >
      <p style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
        <span aria-hidden="true" style={dot(working)} />
        <strong style={{ fontSize: 15, fontWeight: 600 }}>
          {paused
            ? m["agents.sheet.paused"]()
            : working
              ? m["agents.sheet.working"]()
              : m["agents.sheet.idle"]()}
        </strong>
        <span style={MUTED}>{last}</span>
      </p>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <div
          style={{ flex: 1, minInlineSize: 0, display: "flex", flexDirection: "column", gap: 2 }}
        >
          {paused ? (
            <p style={LEAD}>{m["agents.sheet.pausedLead"]()}</p>
          ) : activity ? (
            <>
              <p style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>
                {m["agents.sheet.ticket"]({ key: activity.key, title: activity.title })}
              </p>
              <p style={LEAD}>{activity.detail}</p>
            </>
          ) : (
            <p style={LEAD}>{m["agents.sheet.idleLead"]()}</p>
          )}
        </div>
        {!paused && activity && hasApp(TICKETS_APP) ? (
          <Button
            variant="secondary"
            onClick={() => openApp(TICKETS_APP, `/ticket/${activity.key}`)}
          >
            {m["agents.sheet.openTicket"]()}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * An agent's sheet (boards FinAgentsFiche, FinAgentsPause, FinAgentsSombre): its person, product and machine, what it
 * does now, what its person's role lets it do and what it never will, and its latest actions. Its person, the Owner and
 * the Admin pause, resume or unplug it (`Débrancher…` asks first: it cannot be undone).
 */
export function AgentSheet({
  agentId,
  activity,
  onBack,
  onChanged,
  m,
}: {
  agentId: string;
  activity: ActivityRead | null;
  onBack(): void;
  /** Something changed that the list shows too. */
  onChanged(): void;
  m: Messages;
}) {
  const host = useModuleHost();
  const { layer } = useShell();
  const format = useFormat();
  const { state, reload } = useAgent(agentId);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const back = (
    <IconButton
      icon="chevron_left"
      directional
      variant="outline"
      label={m["agents.sheet.back"]()}
      onClick={onBack}
    />
  );
  if (state.kind === "loading") return <SkeletonList label={m["agents.load.loading"]()} />;
  if (state.kind === "failed" || state.kind === "gone") {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {back}
        <p role={state.kind === "failed" ? "alert" : undefined} style={LEAD}>
          {state.kind === "gone" ? m["agents.sheet.gone"]() : m["agents.load.failed"]()}
        </p>
        {state.kind === "failed" ? (
          <Button onClick={reload}>{m["agents.load.retry"]()}</Button>
        ) : null}
      </div>
    );
  }
  const agent = state.data;
  const client = m["agents.word.client"]({ client: clientKey(agent.client) });
  const act = (operation: string, input: unknown, after: () => void) => {
    setBusy(true);
    setFailed(false);
    host.call(operation, input).then(
      () => {
        setBusy(false);
        after();
        onChanged();
      },
      () => {
        setBusy(false);
        setFailed(true);
      },
    );
  };
  const rightsLabel = agent.person.role
    ? m["agents.sheet.rightsOf"]({
        name: firstNameOf(agent.person.name),
        role: m["agents.word.role"]({ role: agent.person.role }),
      })
    : null;
  return (
    <>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
        {back}
        <Person name={agent.person.name} size={48} />
        <div style={{ flex: "1 1 240px", minInlineSize: 0 }}>
          <h1 style={H1}>{client}</h1>
          <p style={{ ...LEAD, marginBlockStart: 2 }}>
            {m["agents.sheet.subline"]({
              person: agent.person.name,
              machine: agent.machine ?? m["agents.list.noMachine"](),
              date: format.date(dateOf(agent.connectedAt), { day: "numeric", month: "short" }),
            })}
          </p>
        </div>
        {agent.canManage ? (
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                act(agent.paused ? "agents.resume" : "agents.pause", { agentId: agent.id }, reload)
              }
            >
              {agent.paused ? m["agents.sheet.resume"]() : m["agents.sheet.pause"]()}
            </Button>
            <button
              type="button"
              disabled={busy}
              style={DANGER_LINK}
              onClick={() => setAsking(true)}
            >
              {m["agents.sheet.unplug"]()}
            </button>
          </div>
        ) : null}
      </div>
      {failed ? (
        <p role="alert" style={{ ...SMALL, color: "var(--ko-danger-text)" }}>
          {m["agents.action.failed"]()}
        </p>
      ) : null}
      <Status agent={agent} activity={activity} m={m} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 18 }}>
        <div style={COLUMN}>
          {agent.rights.length > 0 ? (
            <Rights
              label={m["agents.sheet.can"]()}
              items={agent.rights.map((right) => m[`agents.right.${right}`]())}
              can
            />
          ) : (
            <section aria-label={m["agents.sheet.can"]()} style={SECTION}>
              <h2 style={LABEL}>{m["agents.sheet.can"]()}</h2>
              <p style={SMALL}>{m["agents.sheet.noRights"]()}</p>
            </section>
          )}
        </div>
        <div style={COLUMN}>
          <Rights
            label={m["agents.sheet.never"]()}
            items={HUMAN_ONLY.map((item) => m[`agents.humanOnly.${item}`]())}
            can={false}
          />
        </div>
      </div>
      {rightsLabel ? (
        <p style={{ ...SMALL, fontSize: 13, marginBlockStart: -4 }}>{rightsLabel}</p>
      ) : null}
      <Actions agent={agent} m={m} />
      {asking ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAsking(false)}
          title={m["agents.unplug.title"]({ client })}
          description={m["agents.unplug.lead"]({ name: firstNameOf(agent.person.name) })}
          confirmLabel={m["agents.unplug.confirm"]()}
          cancelLabel={m["agents.unplug.cancel"]()}
          tone="danger"
          container={layer}
          onConfirm={() => {
            setAsking(false);
            act("agents.revokeToken", { tokenId: agent.id }, onBack);
          }}
        />
      ) : null}
    </>
  );
}
