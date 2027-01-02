import type { bindMessages } from "@koklo/kit";
import { avatarToneOf, initialsOf, readOf, useModuleHost, useShell } from "@koklo/shell";
import {
  Button,
  FRAME_SANDBOX,
  frameDocument,
  Icon,
  IconButton,
  SkeletonList,
  Tabs,
  useFormat,
  useFrameFonts,
} from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import type { ticketsMessages } from "../../messages.ts";
import type { TicketRead } from "../../operations/ticket.ts";
import { PullRequestTab } from "./pull-request.tsx";
import { CLIENT_NAMES, SessionTab } from "./session.tsx";
import { StateChip } from "./sprint-card.tsx";
import { ALERT, CENTER, H1, LEAD, NOTICE_TITLE, SECTION_TITLE } from "./styles.ts";

type Messages = ReturnType<typeof bindMessages<typeof ticketsMessages>>;

/** The Functional app, where a feature opens (`/feature/F-016`). */
const FUNCTIONAL_APP = "functional";

type Read<Data> =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "missing" }
  | { readonly kind: "read"; readonly data: Data };

/** `tickets.ticket` for the ticket shown, read again when something changed (KO-1280). */
function useTicket(key: string) {
  const host = useModuleHost();
  const { projectId, onChanged, errorOf } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read<TicketRead>>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<TicketRead>("tickets.ticket", { projectId, ticket: key }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      (error: unknown) => {
        if (mine !== latest.current) return;
        const missing = errorOf(error)?.key === "tickets.error.noTicket";
        setState((before) =>
          before.kind === "read" ? before : { kind: missing ? "missing" : "failed" },
        );
      },
    );
  }, [read, errorOf, projectId, key]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}

interface HistoryRead {
  readonly entries: readonly { id: string; author: string; text: string; when: string }[];
  readonly complete: boolean;
}

/** `tickets.history`, once its tab is open, read again when something changed. */
function useHistory(key: string, open: boolean) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read<HistoryRead>>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<HistoryRead>("tickets.history", { projectId, ticket: key }).then(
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

const SUPPORT_WORDS = {
  phone: "tickets.screen.phone",
  desktop: "tickets.screen.desktop",
  tablet: "tickets.screen.tablet",
} as const;

const firstName = (name: string) => name.split(" ")[0] ?? name;

const MONO: CSSProperties = { fontFamily: "var(--ko-font-mono)", fontSize: 13 };
const MUTED: CSSProperties = { color: "var(--ko-muted)" };
const HEAD_ROW: CSSProperties = { display: "flex", alignItems: "center", gap: 14 };
const BODY: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "flex-start",
  gap: 20,
  marginBlockStart: 2,
};
const MAIN: CSSProperties = {
  flex: "1 1 420px",
  minInlineSize: 0,
  display: "flex",
  flexDirection: "column",
  gap: 18,
};
const SECTION: CSSProperties = { display: "flex", flexDirection: "column", gap: 11 };
const BOX: CSSProperties = {
  margin: 0,
  padding: 0,
  listStyle: "none",
  border: "1px solid var(--ko-border)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  overflow: "hidden",
};
const FEATURE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  alignItems: "center",
  gap: 12,
  inlineSize: "100%",
  // 60 px a row with the line between rows, as the board draws them.
  minBlockSize: 59,
  padding: "6px 22px 6px 16px",
  border: 0,
  background: "none",
  color: "inherit",
  font: "inherit",
  textAlign: "start",
};
const SIDE: CSSProperties = {
  flex: "0 1 300px",
  minInlineSize: 0,
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  padding: "14px 14px 12px",
  border: "1px solid var(--ko-border)",
  borderRadius: 14,
  background: "var(--ko-raised)",
};
const SIDE_LABEL: CSSProperties = { margin: 0, fontSize: 13, lineHeight: "18px", ...MUTED };
/** The side card's smaller lines: who validated the screen, the agent. */
const SIDE_LINE: CSSProperties = { margin: 0, fontSize: 14, lineHeight: "19px", ...MUTED };
const AVATAR: CSSProperties = { inlineSize: 32, blockSize: 32, fontSize: 12, flex: "none" };

/** How the side card draws the mockup: 270 by 150 px, the main support's page scaled to its width. */
const THUMB = { width: 270, height: 150 } as const;

/**
 * The validated screen's mockup on its main support, in the shared sandboxed frame's rules (KO-802: no script, no
 * origin, nothing fetched), its page laid out at the support's width and scaled down to the card.
 */
function MockupThumbnail({
  mockup,
  label,
}: {
  mockup: NonNullable<NonNullable<TicketRead["screen"]>["mockup"]>;
  label: string;
}) {
  const faces = useFrameFonts(mockup.html);
  // Inside its 1 px border.
  const scale = (THUMB.width - 2) / mockup.width;
  return (
    <figure
      aria-label={label}
      data-support={mockup.support}
      data-mockup="drawn"
      style={{
        boxSizing: "border-box",
        margin: 0,
        inlineSize: THUMB.width,
        maxInlineSize: "100%",
        blockSize: THUMB.height,
        border: "1px solid var(--ko-border)",
        borderRadius: 10,
        overflow: "hidden",
        background: "#f8f8fa",
      }}
    >
      {faces === undefined ? null : (
        <iframe
          title={label}
          sandbox={FRAME_SANDBOX}
          srcDoc={frameDocument(mockup.html, faces)}
          referrerPolicy="no-referrer"
          tabIndex={-1}
          style={{
            display: "block",
            inlineSize: mockup.width,
            blockSize: Math.ceil((THUMB.height - 2) / scale),
            border: 0,
            colorScheme: "light",
            transform: `scale(${scale})`,
            transformOrigin: "0 0",
            pointerEvents: "none",
          }}
        />
      )}
    </figure>
  );
}

/** `Validé par Marie le 8 févr., ordinateur et téléphone`: the main support first. */
function validatedLine(m: Messages, format: ReturnType<typeof useFormat>, data: TicketRead) {
  const screen = data.screen;
  const validated = screen?.validated;
  if (!screen || !validated) return m["tickets.screen.notValidated"]();
  const main = screen.mockup?.support;
  const supports = [...validated.supports].sort((a, b) => Number(b === main) - Number(a === main));
  const words = format.list(supports.map((support) => m[SUPPORT_WORDS[support]]()));
  const date = format.date(validated.at, { day: "numeric", month: "short" });
  return validated.by
    ? m["tickets.screen.validated"]({ name: firstName(validated.by), date, supports: words })
    : m["tickets.screen.validatedNoName"]({ date, supports: words });
}

/**
 * The side card (board FinTicketsTicket): `Écran validé` with its mockup, its number and title, who validated it for
 * the client and when, `Comparer avec l’écran construit` once a built screen was pushed (KO-908); then `Personne`, her
 * avatar, her name and the agent working with her rights.
 */
function SideCard({ data, onCompare, m }: { data: TicketRead; onCompare(): void; m: Messages }) {
  const format = useFormat();
  const screen = data.screen;
  const person = data.ticket.assignee;
  const agent = data.ticket.agent;
  const client = agent ? (CLIENT_NAMES[agent.client] ?? m["tickets.person.otherAgent"]()) : null;
  return (
    <aside aria-label={m["tickets.screen.title"]()} style={SIDE}>
      <p style={SIDE_LABEL}>{m["tickets.screen.title"]()}</p>
      {screen ? (
        <>
          <div style={{ marginBlockStart: 11 }}>
            {screen.mockup ? (
              <MockupThumbnail
                mockup={screen.mockup}
                label={m["tickets.screen.mockup"]({ id: screen.id })}
              />
            ) : (
              <div
                style={{
                  boxSizing: "border-box",
                  display: "grid",
                  placeItems: "center",
                  inlineSize: THUMB.width,
                  maxInlineSize: "100%",
                  blockSize: THUMB.height,
                  border: "1px solid var(--ko-border)",
                  borderRadius: 10,
                  background: "var(--ko-sunken)",
                  fontSize: 14,
                  ...MUTED,
                }}
              >
                {m["tickets.screen.notDrawn"]()}
              </div>
            )}
          </div>
          <p style={{ margin: "10px 0 0", fontSize: 15, fontWeight: 600, lineHeight: "20px" }}>
            <span style={{ ...MONO, fontWeight: 400, ...MUTED }}>{screen.id}</span>
            {screen.title ? ` ${screen.title}` : null}
          </p>
          <p style={SIDE_LINE}>{validatedLine(m, format, data)}</p>
          {screen.pushed ? (
            <Button
              variant="secondary"
              onClick={onCompare}
              style={{ blockSize: 36, marginBlockStart: 10 }}
            >
              {m["tickets.screen.compare"]()}
            </Button>
          ) : null}
        </>
      ) : (
        <p style={{ ...SIDE_LINE, marginBlockStart: 8 }}>{m["tickets.screen.none"]()}</p>
      )}
      <hr
        style={{
          inlineSize: "100%",
          margin: "14px 0",
          border: 0,
          borderBlockStart: "1px solid var(--ko-border)",
        }}
      />
      <p style={SIDE_LABEL}>{m["tickets.person.title"]()}</p>
      {person ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBlockStart: 12 }}>
          <span
            aria-hidden="true"
            className="ko-shell-avatar"
            data-tone={avatarToneOf(person.name ?? person.id)}
            style={AVATAR}
          >
            {person.name ? initialsOf(person.name) : ""}
          </span>
          <div style={{ minInlineSize: 0 }}>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 600, lineHeight: "20px" }}>
              {person.name ?? ""}
            </p>
            {client ? (
              <p style={{ ...SIDE_LINE, lineHeight: "18px" }}>
                {m["tickets.person.agent"]({ client })}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <p style={{ ...SIDE_LINE, marginBlockStart: 8 }}>{m["tickets.ticket.unassigned"]()}</p>
      )}
    </aside>
  );
}

/**
 * `À construire`: the features the ticket carries (each opens in the Functional app), its test scenarios, and when it
 * is done.
 */
function BuildTab({ data, onCompare, m }: { data: TicketRead; onCompare(): void; m: Messages }) {
  const { openApp, hasApp } = useShell();
  const functional = hasApp(FUNCTIONAL_APP);
  const tags = data.features.map((feature) => feature.scenario).join(", ");
  const done = [
    m["tickets.doneWhen.tests"](),
    ...(data.screen ? [m["tickets.doneWhen.screen"]({ limit: data.driftLimit })] : []),
    m["tickets.doneWhen.review"](),
  ];
  return (
    <div style={BODY}>
      <div style={MAIN}>
        <section aria-labelledby="ticket-features" style={{ ...SECTION, gap: 10 }}>
          <h2 id="ticket-features" style={{ ...SECTION_TITLE, display: "flex", gap: 10 }}>
            {m["tickets.ticket.features"]()}
            {data.criteria === null ? null : (
              <span
                style={{
                  position: "relative",
                  insetBlockStart: -1,
                  fontSize: 14,
                  fontWeight: 400,
                  alignSelf: "flex-end",
                  ...MUTED,
                }}
              >
                {m["tickets.ticket.criteria"]({ count: data.criteria })}
              </span>
            )}
          </h2>
          {data.features.length === 0 ? null : (
            <ul style={BOX}>
              {data.features.map((feature, index) => {
                const content = (
                  <>
                    <span style={{ ...MONO, flex: "0 0 66px", ...MUTED }}>{feature.id}</span>
                    <span style={{ flex: 1, minInlineSize: 0 }}>
                      <span
                        style={{
                          display: "block",
                          position: "relative",
                          insetBlockStart: -1,
                          fontSize: 15,
                          fontWeight: 600,
                          lineHeight: "19px",
                        }}
                      >
                        {feature.title ?? feature.id}
                      </span>
                      {feature.group ? (
                        <span
                          style={{ display: "block", fontSize: 14, lineHeight: "19px", ...MUTED }}
                        >
                          {feature.group.title}
                        </span>
                      ) : null}
                    </span>
                    {feature.criteria === null ? null : (
                      <span style={{ flex: "0 0 101px", fontSize: 14, ...MUTED }}>
                        {m["tickets.ticket.criteria"]({ count: feature.criteria })}
                      </span>
                    )}
                    {functional ? (
                      <Icon name="chevron_right" size={20} directional style={MUTED} />
                    ) : null}
                  </>
                );
                return (
                  <li
                    key={feature.id}
                    style={index === 0 ? {} : { borderBlockStart: "1px solid var(--ko-border)" }}
                  >
                    {functional ? (
                      <button
                        type="button"
                        style={{ ...FEATURE, cursor: "pointer" }}
                        onClick={() =>
                          openApp(FUNCTIONAL_APP, `/feature/${encodeURIComponent(feature.id)}`)
                        }
                      >
                        {content}
                      </button>
                    ) : (
                      <div style={FEATURE}>{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section aria-labelledby="ticket-scenarios" style={{ ...SECTION, gap: 8 }}>
          <h2 id="ticket-scenarios" style={SECTION_TITLE}>
            {m["tickets.ticket.scenarios"]()}
          </h2>
          <p style={{ ...LEAD, lineHeight: "22px" }}>
            {data.criteria === null
              ? m["tickets.ticket.scenariosUncounted"]({ tags })
              : m["tickets.ticket.scenariosLead"]({ count: data.criteria, tags })}
          </p>
        </section>
        <section aria-labelledby="ticket-done" style={{ ...SECTION, gap: 9, marginBlockStart: 1 }}>
          <h2 id="ticket-done" style={SECTION_TITLE}>
            {m["tickets.doneWhen.title"]()}
          </h2>
          <ul
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              margin: 0,
              padding: 0,
              listStyle: "none",
            }}
          >
            {done.map((line) => (
              <li
                key={line}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  blockSize: 20,
                  fontSize: 15,
                  lineHeight: "20px",
                }}
              >
                <Icon
                  name="check"
                  size={18}
                  style={{ ...MUTED, position: "relative", insetBlockStart: -2 }}
                />
                {line}
              </li>
            ))}
          </ul>
        </section>
      </div>
      <SideCard data={data} onCompare={onCompare} m={m} />
    </div>
  );
}

/** `Historique`: the ticket's entries of the project's log, newest first. */
function HistoryTab({ ticket, open, m }: { ticket: string; open: boolean; m: Messages }) {
  const state = useHistory(ticket, open);
  if (state.kind === "loading")
    return <SkeletonList label={m["tickets.load.loading"]()} rows={3} />;
  if (state.kind !== "read") {
    return (
      <p role="alert" style={LEAD}>
        {m["tickets.history.failed"]()}
      </p>
    );
  }
  const { entries, complete } = state.data;
  return (
    <section aria-label={m["tickets.history.label"]({ key: ticket })} style={SECTION}>
      {entries.length === 0 ? (
        <p style={LEAD}>{m["tickets.history.empty"]()}</p>
      ) : (
        <ul style={BOX}>
          {entries.map((entry, index) => (
            <li
              key={entry.id}
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: 16,
                padding: "12px 16px",
                fontSize: 14,
                ...(index === 0 ? {} : { borderBlockStart: "1px solid var(--ko-border)" }),
              }}
            >
              <span style={{ flex: 1 }}>
                <strong style={{ fontWeight: 600 }}>{entry.author}</strong> {entry.text}
              </span>
              <span style={{ flex: "none", ...MUTED }}>{entry.when}</span>
            </li>
          ))}
        </ul>
      )}
      {complete ? null : <p style={{ ...LEAD, fontSize: 14 }}>{m["tickets.history.partial"]()}</p>}
    </section>
  );
}

/** `TK-110 · Sprint 2 · Moussa et son agent`. */
function leadOf(m: Messages, data: TicketRead): string {
  const { ticket } = data;
  const name = ticket.assignee?.name ? firstName(ticket.assignee.name) : null;
  const who = !name
    ? m["tickets.ticket.unassigned"]()
    : ticket.agent
      ? m["tickets.ticket.withAgent"]({ name })
      : name;
  return [ticket.key, m["tickets.sidebar.sprint"]({ number: ticket.sprint }), who].join(" · ");
}

type Tab = "build" | "session" | "pullRequest" | "history";

/**
 * A ticket's page (KO-905, board FinTicketsTicket): the back button, its title and state, its number, sprint and who
 * builds it; the tabs `À construire` (features, scenarios, when it is done, the validated screen and the person),
 * `Session` (the agent's steps, KO-906), `Pull request` (KO-907) and `Historique` (its entries of the log). The sprint it belongs to is
 * told to the window once read (its trail and sidebar).
 */
export function TicketPage({
  ticket,
  onBack,
  onSprint,
  onCompare,
  m,
}: {
  ticket: string;
  onBack(sprint: number | null): void;
  onSprint(sprint: number): void;
  /** Opens the comparison with the validated screen (KO-908). */
  onCompare(): void;
  m: Messages;
}) {
  const { state, reload } = useTicket(ticket);
  const [tab, setTab] = useState<Tab>("build");
  const sprint = state.kind === "read" ? state.data.ticket.sprint : null;
  useEffect(() => {
    if (sprint !== null) onSprint(sprint);
  }, [sprint, onSprint]);
  const back = (
    <IconButton
      icon="chevron_left"
      directional
      variant="outline"
      label={m["tickets.ticket.back"]()}
      onClick={() => onBack(sprint)}
    />
  );
  if (state.kind === "loading" || state.kind === "failed") {
    return (
      <>
        <div style={HEAD_ROW}>
          {back}
          <h1 style={H1}>{ticket}</h1>
        </div>
        {state.kind === "loading" ? (
          <SkeletonList label={m["tickets.load.loading"]()} rows={5} />
        ) : (
          <div role="alert" style={ALERT}>
            <span>{m["tickets.load.failed"]()}</span>
            <Button onClick={reload}>{m["tickets.load.retry"]()}</Button>
          </div>
        )}
      </>
    );
  }
  if (state.kind === "missing") {
    return (
      <div style={CENTER}>
        <h1 style={NOTICE_TITLE}>{m["tickets.ticket.notFound"]()}</h1>
        <p style={{ ...LEAD, maxInlineSize: 420 }}>
          {m["tickets.error.noTicket"]({ key: ticket })}
        </p>
        <Button variant="primary" onClick={() => onBack(null)}>
          {m["tickets.sprint.back"]()}
        </Button>
      </div>
    );
  }
  const data = state.data;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={HEAD_ROW}>
        {back}
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minInlineSize: 0 }}>
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <h1 style={H1}>{data.ticket.title}</h1>
            <StateChip state={data.ticket.state} m={m} />
          </div>
          <p style={LEAD}>{leadOf(m, data)}</p>
          {data.ticket.blockedReason ? (
            <p style={{ ...LEAD, color: "var(--ko-red-text)", fontWeight: 600 }}>
              {m["tickets.waiting.blocked"]({ reason: data.ticket.blockedReason })}
            </p>
          ) : null}
        </div>
      </div>
      <Tabs
        label={m["tickets.ticket.tabs"]()}
        appearance="segmented"
        listClassName="ko-segmented--spaced"
        value={tab}
        onValueChange={(value) => setTab(value as Tab)}
        items={[
          {
            value: "build",
            label: m["tickets.ticket.tabBuild"](),
            content: <BuildTab data={data} onCompare={onCompare} m={m} />,
          },
          {
            value: "session",
            label: m["tickets.ticket.tabSession"](),
            content: <SessionTab ticket={data.ticket.key} open={tab === "session"} m={m} />,
          },
          {
            value: "pullRequest",
            label: m["tickets.ticket.tabPullRequest"](),
            content: (
              <PullRequestTab
                ticket={data.ticket.key}
                open={tab === "pullRequest"}
                onCompare={onCompare}
                m={m}
              />
            ),
          },
          {
            value: "history",
            label: m["tickets.ticket.tabHistory"](),
            content: <HistoryTab ticket={data.ticket.key} open={tab === "history"} m={m} />,
          },
        ]}
      />
    </div>
  );
}
