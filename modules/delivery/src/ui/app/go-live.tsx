import { useModuleHost } from "@koklo/shell";
import { Button, Icon, SkeletonList, useFormat } from "@koklo/ui";
import { type CSSProperties, useState } from "react";
import type { GoLiveRead } from "../../operations/go-live.ts";
import { useDeliveryRead } from "./read.ts";
import {
  ACTIONS,
  ALERT,
  BANNER,
  BANNER_FAILED,
  BANNER_LEAD,
  BANNER_LIVE,
  BANNER_TEXT,
  BANNER_TITLE,
  FACT_LABEL,
  FACT_VALUE,
  FACTS,
  H1,
  HEAD,
  LEAD,
  LINK,
  MONO,
  SECTION_TITLE,
} from "./styles.ts";
import { clientName, hrefOf, type Messages } from "./words.ts";

type Step = GoLiveRead["steps"][number];

const STEPS: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  margin: 0,
  padding: "4px 20px",
  listStyle: "none",
  borderRadius: 16,
  background: "var(--ko-raised)",
  boxShadow: "0 1px 2px rgb(0 0 0 / 0.04)",
};
const STEP: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "28px minmax(160px, 240px) minmax(0, 1fr)",
  alignItems: "center",
  columnGap: 12,
  minBlockSize: 52,
  borderBlockEnd: "1px solid var(--ko-border)",
};
const STEP_NAME: CSSProperties = { fontSize: 15, fontWeight: 600 };
const STEP_LINE: CSSProperties = { fontSize: 14, color: "var(--ko-muted)" };
const LOG: CSSProperties = {
  margin: 0,
  padding: "12px 14px",
  borderRadius: 12,
  background: "var(--ko-chip)",
  fontFamily: "var(--ko-font-mono)",
  fontSize: 12.5,
  lineHeight: 1.6,
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
};

/** A step's mark: done (green check), current (ring), failed (red cross), to come (empty circle). */
const MARK: Readonly<Record<Step["state"], { icon: string; color: string }>> = {
  done: { icon: "check_circle", color: "var(--ko-green-text)" },
  current: { icon: "radio_button_partial", color: "var(--ko-text)" },
  failed: { icon: "cancel", color: "var(--ko-red-text)" },
  waiting: { icon: "radio_button_unchecked", color: "var(--ko-muted)" },
};

const minutesBetween = (from: string, to: string | null): number =>
  Math.max(0, Math.round(((to ? Date.parse(to) : Date.now()) - Date.parse(from)) / 60_000));

/** A step's line, from the go-live's facts. */
function stepLine(
  m: Messages,
  data: GoLiveRead,
  step: Step,
  day: (at: string) => string,
  time: (at: string) => string,
): string {
  const client = clientName(m, data.client);
  const run = data.deployment;
  switch (step.id) {
    case "signed":
      return data.signed
        ? m["delivery.step.signedDone"]({
            date: day(data.signed.at),
            decision: data.signed.decision,
          })
        : m["delivery.step.signedWaiting"]({ client });
    case "check":
      if (step.state === "done") return m["delivery.step.checkDone"]();
      if (step.state === "failed") return m["delivery.step.checkFailed"]({ client });
      return data.pull
        ? m["delivery.step.checkWaiting"]({ client })
        : m["delivery.step.checkNoPull"]();
    case "merge":
      if (step.state !== "done") return m["delivery.step.mergeWaiting"]();
      return data.pull?.mergedBy && data.pull.mergedAt
        ? m["delivery.step.mergeDone"]({
            name: data.pull.mergedBy,
            date: `${day(data.pull.mergedAt)} ${time(data.pull.mergedAt)}`,
          })
        : m["delivery.step.mergeDoneNoDate"]();
    case "deploy": {
      if (!run) return m["delivery.step.deployWaiting"]({ version: data.version });
      const minutes = minutesBetween(run.startedAt, run.finishedAt);
      const tag = run.ref;
      if (run.state === "succeeded") return m["delivery.step.deployDone"]({ minutes, tag });
      if (run.state === "failed") return m["delivery.step.deployFailed"]({ minutes, tag });
      return m["delivery.step.deployRunning"]({ minutes, tag });
    }
    case "site":
      if (step.state === "done") {
        return run && !run.health
          ? m["delivery.step.siteNoAddress"]()
          : m["delivery.step.siteDone"]();
      }
      if (step.state === "failed") return m["delivery.step.siteFailed"]();
      if (step.state === "current") return m["delivery.step.siteChecking"]();
      return m["delivery.step.siteWaiting"]();
    default:
      if (step.state === "done" && data.liveAt) {
        return m["delivery.step.liveDone"]({ version: data.version, time: time(data.liveAt) });
      }
      if (step.state === "failed") {
        return run?.state === "failed"
          ? m["delivery.step.liveFailed"]()
          : m["delivery.step.liveUnconfirmed"]();
      }
      return m["delivery.step.liveWaiting"]();
  }
}

const STEP_NAMES = {
  signed: "delivery.step.signed",
  check: "delivery.step.check",
  merge: "delivery.step.merge",
  deploy: "delivery.step.deploy",
  site: "delivery.step.site",
  live: "delivery.step.live",
} as const;

const STATE_WORDS = {
  done: "delivery.step.stateDone",
  current: "delivery.step.stateCurrent",
  failed: "delivery.step.stateFailed",
  waiting: "delivery.step.stateWaiting",
} as const;

/** "Ce que Koklo a lu dans le journal", "Créer un ticket", "Relancer la mise en ligne" (KO-1106). */
function FailureCard({ data, m }: { data: GoLiveRead; m: Messages }) {
  const { call, can, projectId } = useModuleHost();
  const [made, setMade] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = data.deployment;
  if (!run) return null;
  const failure = run.failure;
  const reason = failure
    ? ((m as unknown as Record<string, (params?: object) => string>)[failure.reason.key]?.(
        failure.reason.params ?? {},
      ) ?? "")
    : run.health === "silent"
      ? m["delivery.step.siteFailed"]()
      : m["delivery.failure.reading"]();
  const makeTicket = () => {
    setBusy(true);
    setError(false);
    call<{ key: string; version: string }>("delivery.failureTicket", {
      projectId,
      deploymentId: run.id,
    })
      .then((out) =>
        setMade(m["delivery.failure.ticketMade"]({ key: out.key, version: out.version })),
      )
      .catch(() => setError(true))
      .finally(() => setBusy(false));
  };
  return (
    <section style={{ ...BANNER_FAILED, flexDirection: "column", alignItems: "stretch", gap: 12 }}>
      <h2 style={SECTION_TITLE}>{m["delivery.failure.title"]()}</h2>
      {failure?.job ? (
        <p style={BANNER_LEAD}>
          {failure.step
            ? m["delivery.failure.where"]({ step: failure.step, job: failure.job })
            : m["delivery.failure.whereJob"]({ job: failure.job })}
        </p>
      ) : null}
      <p style={BANNER_TITLE}>{reason}</p>
      {failure?.unread ? (
        <p style={BANNER_LEAD}>{m["delivery.failure.unread"]({ reason: failure.unread })}</p>
      ) : null}
      {failure && failure.lines.length > 0 ? (
        <pre style={LOG}>{failure.lines.join("\n")}</pre>
      ) : null}
      <div style={ACTIONS}>
        {can("delivery.report") ? (
          <Button onClick={makeTicket} disabled={busy || made !== null}>
            {m["delivery.failure.createTicket"]()}
          </Button>
        ) : null}
        {run.runUrl ? (
          <a
            className="ko-button ko-button--secondary ko-button--md"
            href={run.runUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={m["delivery.failure.relaunchHint"]()}
          >
            {m["delivery.failure.relaunch"]()}
          </a>
        ) : null}
      </div>
      {made ? (
        <p role="status" style={BANNER_LEAD}>
          {made}
        </p>
      ) : null}
      {error ? (
        <p role="alert" style={BANNER_LEAD}>
          {m["delivery.failure.ticketFailed"]()}
        </p>
      ) : null}
    </section>
  );
}

/**
 * A version's go-live (KO-1104, boards FinLivraisonMiseEnLigne*): its six steps and where each one is, the merge that is
 * always a person's on GitHub, what Koklo read when it failed (KO-1106), and the details it read on GitHub.
 */
export function GoLivePage({ version, m }: { version: string; m: Messages }) {
  const format = useFormat();
  const { state, reload } = useDeliveryRead<GoLiveRead>("delivery.goLive", { version });
  if (state.kind === "loading") return <SkeletonList label={m["delivery.load.loading"]()} />;
  if (state.kind === "failed") {
    return (
      <div role="alert" style={ALERT}>
        <span>
          {state.key === "delivery.error.notSigned"
            ? m["delivery.error.notSigned"]({ version })
            : m["delivery.load.failed"]()}
        </span>
        <Button onClick={reload}>{m["delivery.load.retry"]()}</Button>
      </div>
    );
  }
  const data = state.data;
  const day = (at: string) => format.date(at, { day: "numeric", month: "long" });
  const time = (at: string) => format.date(at, { hour: "2-digit", minute: "2-digit" });
  const unconfirmed = data.state === "failed" && data.deployment?.state === "succeeded";
  const words =
    data.state === "live" && data.liveAt
      ? m["delivery.goLive.liveSince"]({ date: day(data.liveAt) })
      : m["delivery.goLive.state"]({ state: unconfirmed ? "unconfirmed" : data.state });
  const address = data.environment?.address;
  const mergeNow = data.steps.find((step) => step.id === "merge")?.state === "current" && data.pull;
  const client = clientName(m, data.client);
  return (
    <>
      <div style={HEAD}>
        <h1 style={H1}>{m["delivery.goLive.title"]({ version: data.version })}</h1>
        <p style={LEAD}>
          {address
            ? m["delivery.goLive.line"]({ address, state: words })
            : m["delivery.goLive.lineNoAddress"]({ state: words })}
        </p>
      </div>
      <ol style={STEPS} aria-label={m["delivery.goLive.steps"]()}>
        {data.steps.map((step, index) => {
          const mark = MARK[step.state];
          return (
            <li
              key={step.id}
              style={{ ...STEP, ...(index === data.steps.length - 1 ? { borderBlockEnd: 0 } : {}) }}
            >
              <span style={{ color: mark.color, display: "flex" }}>
                <Icon name={mark.icon} size={22} />
                <span className="ko-visually-hidden">{m[STATE_WORDS[step.state]]()}</span>
              </span>
              <span style={STEP_NAME}>{m[STEP_NAMES[step.id]]()}</span>
              <span style={STEP_LINE}>{stepLine(m, data, step, day, time)}</span>
            </li>
          );
        })}
      </ol>
      {mergeNow && data.pull ? (
        <div style={BANNER}>
          <div style={BANNER_TEXT}>
            <p style={BANNER_LEAD}>{m["delivery.merge.sentence"]()}</p>
          </div>
          <a
            className="ko-button ko-button--primary ko-button--md"
            href={data.pull.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {m["delivery.merge.open"]()}
          </a>
        </div>
      ) : null}
      {data.state === "failed" ? <FailureCard data={data} m={m} /> : null}
      {data.state === "live" ? (
        <div style={BANNER_LIVE}>
          <div style={BANNER_TEXT}>
            <p style={BANNER_TITLE}>{m["delivery.live.line"]({ client })}</p>
          </div>
          {address ? (
            <a
              className="ko-button ko-button--secondary ko-button--md"
              href={hrefOf(address)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {m["delivery.banner.openSite"]()}
            </a>
          ) : null}
        </div>
      ) : null}
      <h2 style={SECTION_TITLE}>{m["delivery.details.title"]()}</h2>
      {data.pull ? (
        <dl style={FACTS}>
          <dt style={FACT_LABEL}>{m["delivery.details.pull"]()}</dt>
          <dd style={FACT_VALUE}>
            <a href={data.pull.url} target="_blank" rel="noopener noreferrer" style={LINK}>
              {m["delivery.details.pullValue"]({
                number: data.pull.number,
                title: data.pull.title,
              })}
            </a>
          </dd>
          <dt style={FACT_LABEL}>{m["delivery.details.branches"]()}</dt>
          <dd style={{ ...FACT_VALUE, ...MONO }}>{`${data.pull.head} → ${data.pull.base}`}</dd>
          <dt style={FACT_LABEL}>{m["delivery.details.checks"]()}</dt>
          <dd style={FACT_VALUE}>
            {m["delivery.details.checkValue"]({ state: data.pull.check ?? "pending" })}
          </dd>
          {data.pull.changedFiles !== null ? (
            <>
              <dt style={FACT_LABEL}>{m["delivery.details.files"]()}</dt>
              <dd style={FACT_VALUE}>
                {m["delivery.details.filesValue"]({ count: data.pull.changedFiles })}
              </dd>
            </>
          ) : null}
          {data.deployment?.runUrl ? (
            <>
              <dt style={{ ...FACT_LABEL, borderBlockEnd: 0 }}>{m["delivery.details.run"]()}</dt>
              <dd style={{ ...FACT_VALUE, borderBlockEnd: 0 }}>
                <a
                  href={data.deployment.runUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={LINK}
                >
                  {m["delivery.details.openRun"]()}
                </a>
              </dd>
            </>
          ) : null}
        </dl>
      ) : (
        <p style={LEAD}>{m["delivery.details.none"]()}</p>
      )}
    </>
  );
}
