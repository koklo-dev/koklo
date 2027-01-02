import type { bindMessages } from "@koklo/kit";
import { readOf, useModuleHost } from "@koklo/shell";
import { Button, Icon, SkeletonList, useFormat } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import type { CheckId, CheckState } from "../../domain/checks.ts";
import type { ticketsMessages } from "../../messages.ts";
import type { PullRequestRead } from "../../operations/pull-request.ts";
import { LEAD } from "./styles.ts";

type Messages = ReturnType<typeof bindMessages<typeof ticketsMessages>>;

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly data: PullRequestRead };

/** `tickets.pullRequest`, once its tab is open, read again when something changed (a webhook, a test report). */
function usePullRequest(key: string, open: boolean) {
  const host = useModuleHost();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<PullRequestRead>("tickets.pullRequest", { projectId, ticket: key }).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      // The last known checks stay on screen when a read fails later.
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

const TITLES = {
  tests: "tickets.checkTitle.tests",
  scenarios: "tickets.checkTitle.scenarios",
  screen: "tickets.checkTitle.screen",
  version: "tickets.checkTitle.version",
  review: "tickets.checkTitle.review",
} as const satisfies Record<CheckId, keyof Messages>;

/** A green check, a red cross, a clock. */
const GLYPHS = {
  passed: {
    icon: "check_circle",
    color: "var(--ko-green)",
    label: "tickets.checkState.passed",
  },
  failed: { icon: "cancel", color: "var(--ko-red-text)", label: "tickets.checkState.failed" },
  pending: { icon: "schedule", color: "var(--ko-muted)", label: "tickets.checkState.pending" },
} as const satisfies Record<CheckState, { icon: string; color: string; label: keyof Messages }>;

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
const CARD: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  alignItems: "center",
  gap: 15,
  minBlockSize: 70,
  padding: "11px 16px 13px 17px",
  border: "1px solid var(--ko-border)",
  borderRadius: 12,
  background: "var(--ko-raised)",
};
const CHECK: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  alignItems: "center",
  gap: 12,
  minBlockSize: 61,
  padding: "10px 18px",
};
const TITLE: CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600, lineHeight: "20px" };
const DETAIL: CSSProperties = { margin: 0, fontSize: 14, lineHeight: "20px", ...MUTED };

const firstName = (name: string) => name.split(" ")[0] ?? name;

/** `Branche tk-110-acompte vers develop · ouverte par l’agent de Moussa à 10:42`, or `… · un contrôle bloque`. */
function sublineOf(
  m: Messages,
  pull: NonNullable<PullRequestRead["pullRequest"]>,
  time: (at: string) => string,
) {
  const at = time(pull.openedAt);
  const { openedBy } = pull;
  const name = openedBy.name ? firstName(openedBy.name) : null;
  const who =
    openedBy.kind === "agent" && name
      ? m["tickets.pullRequest.byAgent"]({ name, time: at })
      : name
        ? m["tickets.pullRequest.byPerson"]({ name, time: at })
        : openedBy.login
          ? m["tickets.pullRequest.byLogin"]({ login: openedBy.login, time: at })
          : m["tickets.pullRequest.byNobody"]({ time: at });
  const from = m["tickets.pullRequest.from"]({ branch: pull.headBranch, base: pull.base });
  // A blocking check says more than who opened it (board FinTicketsEcart).
  if (pull.state === "open" && pull.blocking) {
    return [from, m["tickets.pullRequest.blocking"]()].join(" · ");
  }
  const parts = [from, who];
  if (pull.state === "merged") parts.push(m["tickets.pullRequest.merged"]());
  else if (pull.state === "closed") parts.push(m["tickets.pullRequest.closed"]());
  return parts.join(" · ");
}

/**
 * `Pull request` (KO-907, board FinTicketsPR): the card `#42 · Payer l’acompte (TK-110)` with its branch, who opened it
 * and when, and `Ouvrir sur GitHub`; its five checks, each with its glyph and what it says; the footer that Koklo never
 * merges. Before any pull request, `Pas encore de pull request.` and the conventions that let Koklo find it.
 */
export function PullRequestTab({
  ticket,
  open,
  onCompare,
  m,
}: {
  ticket: string;
  open: boolean;
  /** Opens the comparison with the validated screen (KO-908). */
  onCompare(): void;
  m: Messages;
}) {
  const state = usePullRequest(ticket, open);
  const format = useFormat();
  if (state.kind === "loading") {
    return <SkeletonList label={m["tickets.load.loading"]()} rows={4} />;
  }
  if (state.kind === "failed") {
    return (
      <p role="alert" style={LEAD}>
        {m["tickets.pullRequest.failed"]()}
      </p>
    );
  }
  const { pullRequest: pull, conventions } = state.data;
  const footer = (
    <p style={{ ...LEAD, fontSize: 14, marginBlockStart: 0 }}>
      {m["tickets.pullRequest.footer"]()}
    </p>
  );
  if (!pull) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBlockStart: 2 }}>
        <p style={{ ...LEAD, color: "var(--ko-text)" }}>{m["tickets.pullRequest.none"]()}</p>
        <p style={{ ...LEAD, fontSize: 14 }}>
          {m["tickets.pullRequest.conventions"]({
            branch: conventions.branch,
            suffix: conventions.titleSuffix,
          })}
        </p>
        {footer}
      </div>
    );
  }
  const time = (at: string) => format.time(at, { hour: "2-digit", minute: "2-digit" });
  // The built screen drifts: the card leads to the comparison (board FinTicketsEcart).
  const screenFails =
    pull.state === "open" &&
    pull.checks.some((check) => check.id === "screen" && check.state === "failed");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBlockStart: 2 }}>
      <div style={CARD} data-state={pull.state}>
        <Icon
          name="merge"
          size={20}
          style={{ flex: "none", position: "relative", top: 1, ...MUTED }}
        />
        <div style={{ flex: 1, minInlineSize: 0 }}>
          <p style={TITLE}>{`#${pull.number} · ${pull.title}`}</p>
          <p style={DETAIL}>{sublineOf(m, pull, time)}</p>
        </div>
        {screenFails ? (
          <Button variant="primary" onClick={onCompare} style={{ flex: "none" }}>
            {m["tickets.pullRequest.compare"]()}
          </Button>
        ) : (
          <a
            className="ko-button ko-button--primary ko-button--md"
            href={pull.url}
            target="_blank"
            rel="noreferrer noopener"
            style={{ flex: "none", textDecoration: "none" }}
          >
            {m["tickets.pullRequest.open"]()}
          </a>
        )}
      </div>
      <ul aria-label={m["tickets.pullRequest.checks"]()} style={BOX}>
        {pull.checks.map((check, index) => {
          const glyph = GLYPHS[check.state];
          return (
            <li
              key={check.id}
              data-check={check.id}
              data-state={check.state}
              style={
                index === 0 ? CHECK : { ...CHECK, borderBlockStart: "1px solid var(--ko-border)" }
              }
            >
              <Icon
                name={glyph.icon}
                size={22}
                role="img"
                aria-hidden={false}
                aria-label={m[glyph.label]()}
                style={{ flex: "none", color: glyph.color }}
              />
              <div style={{ minInlineSize: 0 }}>
                <p style={TITLE}>{m[TITLES[check.id]]()}</p>
                <p style={DETAIL}>{check.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {footer}
    </div>
  );
}
