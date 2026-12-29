import { useModuleHost, useShell } from "@koklo/shell";
import { Button, ConfirmDialog, DecisionCard, Icon, ReasonDialog, useFormat } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useState } from "react";
import type { Framing, FunctionalApi } from "./api.ts";
import type { Messages } from "./labels.ts";
import { H1, MUTED, PAGE, ROW } from "./styles.ts";

const DAY = { day: "numeric", month: "short" } as const;

const READY: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: 14,
  // 69 px high with its button, as board FinRelecturePret draws it.
  padding: "14px 14px 14.5px 18px",
  borderRadius: 18,
  background: "var(--ko-green-bg)",
};

/**
 * What the framing says of the current version (who froze or set the Functional spec aside, and when), read again with
 * each `read` of the spec. Undefined while unknown, or for a person who may not read the framing.
 */
export function useFraming(api: FunctionalApi, read: unknown): Framing | undefined {
  const [framing, setFraming] = useState<Framing>();
  useEffect(() => {
    if (read === undefined) return;
    let live = true;
    api.framing().then(
      (next) => live && setFraming(next),
      () => live && setFraming(undefined),
    );
    return () => {
      live = false;
    };
  }, [api, read]);
  return framing;
}

/**
 * One change of the deliverable's state (KO-407): the desktop and the window read again; a refusal is said in the
 * server's words (`2 propositions à relire`).
 */
export function useSettle(reload: () => void, m: Messages) {
  const host = useModuleHost();
  const [refused, setRefused] = useState<string | null>(null);
  const say = useCallback(
    (error: unknown) => host.proposalErrorText(error) ?? m["functional.page.actionFailed"](),
    [host, m],
  );
  const done = useCallback(() => {
    host.changed?.();
    reload();
  }, [host, reload]);
  const settle = useCallback(
    (call: Promise<unknown>) => {
      setRefused(null);
      call.then(done, (error: unknown) => {
        setRefused(say(error));
        reload();
      });
    },
    [done, say, reload],
  );
  return { refused, settle, done, say };
}

/** Everything is reviewed: the Functional spec can be frozen. */
export function ReadyBanner({
  version,
  client,
  onFreeze,
  m,
}: {
  version: string;
  client: string | null;
  onFreeze(): void;
  m: Messages;
}) {
  return (
    <div style={READY}>
      <span style={{ display: "flex", color: "var(--ko-green-text)" }}>
        <Icon name="task_alt" size={22} />
      </span>
      <span
        style={{
          flex: "1 1 240px",
          display: "flex",
          flexDirection: "column",
          gap: 2,
          lineHeight: 1.2,
        }}
      >
        <strong style={{ fontSize: 15 }}>{m["functional.freeze.readyTitle"]()}</strong>
        <span style={{ ...MUTED, fontSize: 14 }}>
          {m["functional.freeze.readyText"]({
            version,
            client: client ?? m["functional.freeze.theClient"](),
          })}
        </span>
      </span>
      <Button variant="primary" icon="verified" onClick={onFreeze}>
        {m["functional.freeze.button"]({ version })}
      </Button>
    </div>
  );
}

/** The frozen banner (board FinCadrageFige). */
export function FrozenBanner({
  version,
  framing,
  onReopen,
  m,
}: {
  version: string;
  framing: Framing;
  /** Absent for who may not reopen. */
  onReopen: (() => void) | undefined;
  m: Messages;
}) {
  const { openApp } = useShell();
  const format = useFormat();
  const [asking, setAsking] = useState(false);
  const changed = framing.deliverables.find((line) => line.id === "functional")?.changed;
  if (!changed) return null;
  const client = framing.client ?? m["functional.freeze.theClient"]();
  const facts = {
    date: format.date(changed.at, DAY),
    features: m["functional.groups.features"]({ count: framing.functional?.features ?? 0 }),
    criteria: m["functional.groups.criteria"]({ count: framing.functional?.criteria ?? 0 }),
    version,
    client,
  };
  return (
    <>
      <DecisionCard
        icon="verified"
        tone="done"
        title={m["functional.freeze.title"]({ version })}
        note={m["functional.freeze.others"]()}
        actions={
          <>
            {onReopen ? (
              <Button variant="quiet" onClick={() => setAsking(true)}>
                {m["functional.freeze.reopen"]()}
              </Button>
            ) : null}
            <Button variant="primary" onClick={() => openApp("framing")}>
              {m["functional.freeze.seeFraming"]()}
              <Icon name="arrow_forward" size={18} directional />
            </Button>
          </>
        }
      >
        {changed.by
          ? m["functional.freeze.text"]({ ...facts, name: changed.by.split(/\s+/)[0] ?? "" })
          : m["functional.freeze.textNoName"](facts)}
      </DecisionCard>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={m["functional.freeze.reopenTitle"]({ version })}
        description={m["functional.freeze.reopenText"]({ version, client })}
        confirmLabel={m["functional.freeze.reopen"]()}
        cancelLabel={m["functional.confirm.cancel"]()}
        onConfirm={() => onReopen?.()}
      />
    </>
  );
}

/** "Not for this version", asking why. */
export function DismissButton({
  version,
  dismiss,
  failed,
  m,
}: {
  version: string;
  dismiss(reason: string): Promise<void>;
  failed(error: unknown): string;
  m: Messages;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button
        variant="quiet"
        size="sm"
        icon="block"
        onClick={() => setAsking(true)}
        style={{ color: "var(--ko-muted)", fontWeight: 500 }}
      >
        {m["functional.empty.skip"]()}
      </Button>
      <ReasonDialog
        open={asking}
        onOpenChange={setAsking}
        title={m["functional.dismiss.title"]({ version })}
        label={m["functional.dismiss.reason"]()}
        confirmLabel={m["functional.dismiss.confirm"]()}
        cancelLabel={m["functional.form.cancel"]()}
        closeLabel={m["functional.form.close"]()}
        onConfirm={dismiss}
        failed={failed}
      />
    </>
  );
}

/** The Functional spec set aside for the version (board FinCadrageEcarte). */
export function DismissedView({
  version,
  framing,
  onRestore,
  refused,
  m,
}: {
  version: string;
  framing: Framing | undefined;
  onRestore: (() => void) | undefined;
  refused: string | null;
  m: Messages;
}) {
  const { openApp } = useShell();
  const format = useFormat();
  const changed = framing?.deliverables.find((line) => line.id === "functional")?.changed;
  const facts = {
    date: changed ? format.date(changed.at, DAY) : "",
    // The sentence brings its own full stop.
    reason: changed?.reason?.replace(/[.\s]+$/, "") ?? "",
    client: framing?.client ?? m["functional.freeze.theClient"](),
  };
  return (
    <div style={{ ...PAGE, gap: 20, maxInlineSize: 960 }}>
      <div style={{ ...ROW, alignItems: "baseline", marginBlock: "3px 1px" }}>
        <h1 style={H1}>{m["functional.app.title"]()}</h1>
        <span style={{ ...MUTED, fontSize: 15 }}>{m["functional.app.subtitle"]()}</span>
      </div>
      <DecisionCard
        icon="block"
        title={m["functional.dismiss.heading"]({ version })}
        note={m["functional.dismiss.later"]()}
        actions={
          <>
            {onRestore ? (
              <Button variant="quiet" onClick={onRestore}>
                {m["functional.dismiss.restore"]()}
              </Button>
            ) : null}
            <Button variant="primary" onClick={() => openApp("framing")}>
              {m["functional.freeze.seeFraming"]()}
              <Icon name="arrow_forward" size={18} directional />
            </Button>
          </>
        }
      >
        {changed?.by
          ? m["functional.dismiss.text"]({ ...facts, name: changed.by.split(/\s+/)[0] ?? "" })
          : changed
            ? m["functional.dismiss.textNoName"](facts)
            : null}
      </DecisionCard>
      {refused ? <p role="alert">{refused}</p> : null}
      <p style={{ ...MUTED, fontSize: 14 }}>{m["functional.dismiss.would"]()}</p>
    </div>
  );
}
