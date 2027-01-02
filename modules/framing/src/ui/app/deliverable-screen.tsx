import { bindMessages } from "@koklo/kit";
import {
  type AppWindowProps,
  readOf,
  useModuleHost,
  useShell,
  useWindowSubtitle,
  WindowBreadcrumb,
} from "@koklo/shell";
import { Button, DecisionCard, Icon, ReasonDialog, useFormat } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import { FRAMING_DELIVERABLES } from "../../domain/deliverables.ts";
import { framingMessages } from "../../messages.ts";
import type { FramingOverview } from "../../operations/overview.ts";

const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  gap: 20,
  maxInlineSize: 960,
  padding: "34px clamp(16px, 4cqi, 40px) 24px",
};
const HEADING: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "baseline",
  gap: 12,
  marginBlock: "3px 1px",
};
const MUTED: CSSProperties = { margin: 0, color: "var(--ko-muted)", fontSize: 15 };
const DAY = { day: "numeric", month: "short" } as const;

/**
 * A deliverable whose app is not built yet: what it will describe, and "Not for this version" (KO-407, board
 * FinCadrageEcarte). Should it be set aside, the window says by whom and why, and offers to bring it back.
 */
export default function DeliverableScreen({ appKey }: AppWindowProps) {
  const { locale, date } = useFormat();
  const m = useMemo(() => bindMessages(framingMessages, locale), [locale]);
  const { openApp } = useShell();
  const host = useModuleHost();
  const { projectId, call } = host;
  const id = FRAMING_DELIVERABLES.find((item) => appKey === `framing.${item}`) ?? "functional";
  const [data, setData] = useState<FramingOverview>();
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const read = useCallback(() => {
    // Without the framing's answer the window still says what the deliverable will hold.
    // Shared with the desktop and the other windows reading the overview (KO-1280).
    readOf(host)<FramingOverview>("framing.overview", { projectId }).then(setData, () => undefined);
  }, [host, projectId]);
  useEffect(() => read(), [read]);
  useEffect(() => host.onChanged?.(read), [host.onChanged, read]);
  const line = data?.deliverables.find((item) => item.id === id);
  const version = data?.version.number ?? "";
  const dismissed = line?.state === "dismissed";
  const manages = data?.canManage === true && !data.version.signed;
  useWindowSubtitle(dismissed ? m["framing.dismiss.heading"]({ version }) : undefined);
  const change = async (operation: "dismiss" | "restore", input: object = {}) => {
    await call(`framing.${operation}`, { projectId, deliverable: id, ...input });
    host.changed?.();
    read();
  };
  const say = (error: unknown) => host.proposalErrorText(error) ?? m["framing.dismiss.failed"]();
  const name = m[`framing.deliverable.${id}`]();
  const changed = line?.changed;
  const facts = {
    date: changed ? date(changed.at, DAY) : "",
    // The sentence brings its own full stop.
    reason: changed?.reason?.replace(/[.\s]+$/, "") ?? "",
    client: data?.client ?? m["framing.dismiss.theClient"](),
  };
  return (
    <div style={PAGE}>
      {dismissed ? (
        <WindowBreadcrumb
          label={m["framing.trail.label"]()}
          items={[
            { id: "framing", label: m["framing.app.title"](), onSelect: () => openApp("framing") },
            { id, label: name },
          ]}
        />
      ) : null}
      <div style={HEADING}>
        <h1
          style={{
            margin: 0,
            fontSize: 28,
            fontWeight: 600,
            letterSpacing: "-0.02em",
            lineHeight: 1.2,
          }}
        >
          {name}
        </h1>
        <span style={MUTED}>{m[`framing.title.${id}`]()}</span>
      </div>
      {dismissed ? (
        <>
          <div style={{ alignSelf: "stretch" }}>
            <DecisionCard
              icon="block"
              title={m["framing.dismiss.heading"]({ version })}
              note={m["framing.dismiss.later"]()}
              actions={
                <>
                  {manages ? (
                    <Button
                      variant="quiet"
                      onClick={() => {
                        setFailed(false);
                        change("restore").catch(() => setFailed(true));
                      }}
                    >
                      {m["framing.dismiss.restore"]()}
                    </Button>
                  ) : null}
                  <Button variant="primary" onClick={() => openApp("framing")}>
                    {m["framing.dismiss.seeFraming"]()}
                    <Icon name="arrow_forward" size={18} directional />
                  </Button>
                </>
              }
            >
              {changed?.by
                ? m["framing.dismiss.text"]({ ...facts, name: changed.by.split(/\s+/)[0] ?? "" })
                : m["framing.dismiss.textNoName"](facts)}
            </DecisionCard>
          </div>
          <p style={{ ...MUTED, fontSize: 14 }}>{m[`framing.would.${id}`]()}</p>
        </>
      ) : (
        <>
          <p style={{ margin: 0, maxInlineSize: 520 }}>{m[`framing.lead.${id}`]()}</p>
          <p style={{ ...MUTED, fontSize: 14 }}>{m["framing.overview.coming"]()}</p>
          {manages && line?.state !== "frozen" ? (
            <Button variant="quiet" size="sm" icon="block" onClick={() => setAsking(true)}>
              {m["framing.dismiss.button"]()}
            </Button>
          ) : null}
        </>
      )}
      {failed ? <p role="alert">{m["framing.dismiss.failed"]()}</p> : null}
      <ReasonDialog
        open={asking}
        onOpenChange={setAsking}
        title={m["framing.dismiss.title"]({ name, version })}
        label={m["framing.dismiss.reason"]()}
        confirmLabel={m["framing.dismiss.confirm"]()}
        cancelLabel={m["framing.dismiss.cancel"]()}
        closeLabel={m["framing.dismiss.close"]()}
        onConfirm={(reason) => change("dismiss", { reason })}
        failed={say}
      />
    </div>
  );
}
