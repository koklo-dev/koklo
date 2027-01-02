import { useModuleHost, useShell } from "@koklo/shell";
import { Button, SkeletonList, useFormat } from "@koklo/ui";
import { type CSSProperties, useState } from "react";
import type { ReportRead } from "../../operations/report.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { shortCommit } from "./campaign.tsx";
import { usePageRead } from "./read.ts";
import { ConditionList, SignedCard } from "./report-parts.tsx";
import { ALERT, ERROR, H1, LEAD } from "./styles.ts";
import { clientName } from "./words.ts";

/** Delivery, which takes the signed version live (its coming-up app until sprint 11). */
const DELIVERY_APP = "delivery";

/** The board stops the report at 880 px. */
const WIDTH = 880;

const COLUMN: CSSProperties = { display: "flex", flexDirection: "column", maxInlineSize: WIDTH };
/** The board sets the lead closer under the title than the window's other pages. */
const HEAD: CSSProperties = { display: "flex", flexDirection: "column", gap: 2 };
const FOOT: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 24,
  marginBlockStart: 16,
};
const FOOT_TEXT: CSSProperties = {
  flex: 1,
  margin: 0,
  fontSize: 14,
  lineHeight: "21px",
  color: "var(--ko-muted)",
};

/**
 * The acceptance report (boards FinRecettePVPasPret, FinRecettePret; KO-1009): what the client signs, the four
 * conditions, and the footnote naming the commit, with the button to the returns while it is not ready or the one that
 * sends it once it is; once sent, when it left and the button that takes it back; once signed (board FinRecetteSigne,
 * KO-1010), the day she signed, her decision in the Signature row and the button to Delivery.
 */
export function ReportPage({
  client: firstName,
  onReturns,
  m,
}: {
  client: string | null;
  onReturns(): void;
  m: Messages;
}) {
  const { projectId, call, proposalErrorText, version } = useModuleHost();
  const { openApp, hasApp } = useShell();
  const format = useFormat();
  const { state, reload } = usePageRead<ReportRead>("acceptance.report", {});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const client = clientName(m, firstName);
  if (state.kind === "loading") return <SkeletonList label={m["acceptance.load.loading"]()} />;
  if (state.kind === "failed") {
    return (
      <div role="alert" style={ALERT}>
        <span>{m["acceptance.report.failed"]()}</span>
        <Button onClick={reload}>{m["acceptance.load.retry"]()}</Button>
      </div>
    );
  }
  const data = state.data;
  const act = (operation: string, failed: string) => {
    setBusy(true);
    setFailure(null);
    call(operation, { projectId, ...(version ? { versionId: version } : {}) }).then(
      () => {
        setBusy(false);
        reload();
      },
      (error: unknown) => {
        setBusy(false);
        setFailure(proposalErrorText(error) ?? failed);
      },
    );
  };
  const sent = data.campaign.state === "sent" ? data.sent : null;
  const signed = data.campaign.state === "signed" ? data.signature : null;
  return (
    <div style={COLUMN}>
      <div style={HEAD}>
        <h1 style={H1}>{m["acceptance.report.title"]()}</h1>
        <p style={LEAD}>
          {signed
            ? m["acceptance.report.signedOn"]({
                date: format.date(signed.at, { day: "numeric", month: "long" }),
              })
            : m["acceptance.report.lead"]({ client })}
        </p>
      </div>
      <SignedCard content={data.content} client={client} signature={signed} m={m} />
      <ConditionList conditions={data.conditions} client={client} m={m} />
      {sent ? (
        <p style={{ ...LEAD, marginBlockStart: 16 }}>
          {m["acceptance.report.sent"]({
            client,
            date: format.date(sent.at, { day: "numeric", month: "short" }),
          })}
        </p>
      ) : null}
      {sent && data.newerCommit ? (
        <p style={{ ...LEAD, marginBlockStart: 8 }}>
          {m["acceptance.report.newer"]({ commit: shortCommit(data.newerCommit) })}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" style={{ ...ERROR, marginBlockStart: 12 }}>
          {failure}
        </p>
      ) : null}
      <div style={FOOT}>
        <p style={FOOT_TEXT}>
          {data.checkPublished
            ? m["acceptance.report.foot"]({ commit: shortCommit(data.content.commit) })
            : m["acceptance.report.footNoCheck"]({ commit: shortCommit(data.content.commit) })}
        </p>
        {signed ? (
          hasApp(DELIVERY_APP) ? (
            <Button variant="primary" onClick={() => openApp(DELIVERY_APP)}>
              {m["acceptance.report.openDelivery"]()}
            </Button>
          ) : null
        ) : sent ? (
          data.canManage ? (
            <Button
              disabled={busy}
              onClick={() =>
                act("acceptance.withdrawReport", m["acceptance.report.withdrawFailed"]())
              }
            >
              {m["acceptance.report.withdraw"]()}
            </Button>
          ) : null
        ) : data.ready && data.canManage ? (
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => act("acceptance.sendReport", m["acceptance.report.sendFailed"]())}
          >
            {busy ? m["acceptance.report.sending"]() : m["acceptance.overview.send"]({ client })}
          </Button>
        ) : data.ready ? null : (
          <Button onClick={onReturns}>{m["acceptance.overview.seeReturns"]()}</Button>
        )}
      </div>
    </div>
  );
}
