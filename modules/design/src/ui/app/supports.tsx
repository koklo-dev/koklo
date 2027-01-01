import { Button, Modal, Segmented, SkeletonList, Switch, Table } from "@koklo/ui";
import { type CSSProperties, type FormEvent, useEffect, useId, useRef, useState } from "react";
import type { SupportId, SupportPriority } from "../../domain/spec.ts";
import { H1, HEADING, LEAD, PAGE } from "./styles.ts";
import type { Messages } from "./words.ts";

/** A support as `design.supports` gives it. */
export interface SupportRead {
  readonly id: SupportId;
  readonly priority: SupportPriority;
  readonly width: number;
  readonly clientValidates: boolean;
}

export interface SupportsRead {
  readonly canWrite: boolean;
  readonly supports: readonly SupportRead[];
}

/** What the sheet saves: one support's priority and whether the client validates on it. */
export interface SupportSet {
  readonly id: SupportId;
  readonly priority: SupportPriority;
  readonly clientValidates: boolean;
}

/** How a save ended: the sheet closes, says no support would be kept, or says it failed. */
export type SupportSaveResult = "saved" | "noneKept" | "failed";

const NAMES = {
  phone: ["design.support.phone", "design.supports.laterPhone"],
  desktop: ["design.support.desktop", "design.supports.laterDesktop"],
  tablet: ["design.support.tablet", "design.supports.laterTablet"],
} as const;

const supportName = (m: Messages, id: SupportId) => m[NAMES[id][0]]();

/** A support's priority in words: first, then, or left out of the version the desktop follows. */
export function priorityWord(m: Messages, priority: SupportPriority, version: string | null) {
  if (priority === "first") return m["design.supports.first"]();
  if (priority === "then") return m["design.supports.then"]();
  return version
    ? m["design.supports.excluded"]({ version })
    : m["design.supports.excludedNoVersion"]();
}

/** The closing line about the screens' planned version: about the support left out, or about any support. */
export function laterLine(m: Messages, supports: readonly SupportRead[]): string {
  const excluded = supports.filter((support) => support.priority === "excluded");
  const [only] = excluded;
  return excluded.length === 1 && only ? m[NAMES[only.id][1]]() : m["design.supports.laterAny"]();
}

/** Whether the element is narrower than a phone's table can hold (each row then says what its cells mean). */
function useNarrow(limit: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setNarrow(entry.contentRect.width < limit);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [limit]);
  return [ref, narrow] as const;
}

// The board's rows are 47.5 px apart, its header 40 px.
const ROW: CSSProperties = { display: "block", paddingBlock: 5 };
const MUTED = "var(--ko-muted)";

/**
 * The sheet a row opens (KO-706): the support's priority and whether the client validates on it. Setting a support first
 * says which one comes next; an excluded support is validated on by no one. Saving calls `design.setSupports`.
 */
function SupportSheet({
  support,
  supports,
  version,
  client,
  onClose,
  onSave,
  m,
}: {
  support: SupportRead;
  supports: readonly SupportRead[];
  version: string | null;
  client: string;
  onClose(): void;
  onSave(set: SupportSet): Promise<SupportSaveResult>;
  m: Messages;
}) {
  const [priority, setPriority] = useState<SupportPriority>(support.priority);
  const [validates, setValidates] = useState(support.clientValidates);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const ids = { hint: useId(), error: useId() };
  const excluded = priority === "excluded";
  const displaced =
    priority === "first" && support.priority !== "first"
      ? supports.find((item) => item.priority === "first" && item.id !== support.id)
      : undefined;
  const close = (open: boolean) => {
    if (!open && !busy) onClose();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const set = { id: support.id, priority, clientValidates: !excluded && validates };
    if (set.priority === support.priority && set.clientValidates === support.clientValidates) {
      onClose();
      return;
    }
    setBusy(true);
    setFailure(null);
    void onSave(set).then((result) => {
      setBusy(false);
      if (result === "saved") onClose();
      else
        setFailure(
          result === "noneKept" ? m["design.supports.noneKept"]() : m["design.supports.failed"](),
        );
    });
  };
  return (
    <Modal
      open
      onOpenChange={close}
      title={supportName(m, support.id)}
      subtitle={m["design.supports.sheetSubtitle"]({ width: support.width })}
      closeLabel={m["design.supports.close"]()}
      width={460}
    >
      <form
        onSubmit={submit}
        style={{ display: "flex", flexDirection: "column", gap: 16, marginBlockStart: 16 }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={{ fontWeight: 600, fontSize: 15 }}>{m["design.supports.priority"]()}</span>
          <Segmented
            label={m["design.supports.priority"]()}
            value={priority}
            onValueChange={(value) => setPriority(value as SupportPriority)}
            options={(["first", "then", "excluded"] as const).map((value) => ({
              value,
              label: priorityWord(m, value, version),
            }))}
          />
          {displaced ? (
            <span style={{ fontSize: 14, color: MUTED }}>
              {m["design.supports.firstMoves"]({ support: supportName(m, displaced.id) })}
            </span>
          ) : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <Switch
            checked={!excluded && validates}
            disabled={excluded || busy}
            onCheckedChange={setValidates}
            aria-describedby={ids.hint}
            style={{ justifyContent: "space-between", marginInline: -8, fontSize: 15 }}
          >
            <span style={{ fontWeight: 600 }}>{m["design.supports.validates"]({ client })}</span>
          </Switch>
          <span id={ids.hint} style={{ fontSize: 14, color: MUTED }}>
            {excluded
              ? m["design.supports.validatesExcluded"]()
              : m["design.supports.validatesHint"]()}
          </span>
        </div>
        {failure ? (
          <p
            id={ids.error}
            role="alert"
            style={{ margin: 0, fontSize: 14, color: "var(--ko-danger-text)" }}
          >
            {failure}
          </p>
        ) : null}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button
            variant="quiet"
            onClick={() => close(false)}
            disabled={busy}
            style={{ paddingInline: 14, fontWeight: 500 }}
          >
            {m["design.supports.cancel"]()}
          </Button>
          <Button type="submit" variant="primary" disabled={busy} aria-busy={busy || undefined}>
            {busy ? m["design.supports.saving"]() : m["design.supports.save"]()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * The Supports page (board FinDesignSupports, KO-706): its title and sentence, the table of supports (priority, width,
 * whether the client validates on it; a support left out of the version greyed), and the line about the screens' planned
 * version. For someone who holds `design.write`, a row opens a small sheet to set its priority and whether the client
 * validates on it. While nothing is chosen, the page says Koklo proposes the supports with the design system.
 */
export function SupportsPage({
  read,
  failed,
  onRetry,
  version,
  client,
  onSave,
  m,
}: {
  read: SupportsRead | undefined;
  failed: boolean;
  onRetry(): void;
  /** The version the desktop follows ("0.1.0"), null for a project without versions. */
  version: string | null;
  /** The client's first name, or the catalog's word for her. */
  client: string;
  onSave(set: SupportSet): Promise<SupportSaveResult>;
  m: Messages;
}) {
  const [open, setOpen] = useState<SupportId | null>(null);
  const [fit, narrow] = useNarrow(620);
  const heading = (
    <div style={HEADING}>
      <h1 style={H1}>{m["design.sidebar.supports"]()}</h1>
      <p style={LEAD}>{m["design.supports.lead"]()}</p>
    </div>
  );
  if (!read) {
    return (
      <div style={PAGE}>
        {heading}
        {failed ? (
          <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span>{m["design.load.failed"]()}</span>
            <Button onClick={onRetry}>{m["design.load.retry"]()}</Button>
          </div>
        ) : (
          <SkeletonList label={m["design.load.loading"]()} />
        )}
      </div>
    );
  }
  const { supports } = read;
  if (supports.length === 0) {
    return (
      <div style={PAGE}>
        {heading}
        <p style={{ ...LEAD, fontSize: 14, maxInlineSize: 640 }}>{m["design.supports.empty"]()}</p>
      </div>
    );
  }
  const shown = supports.find((support) => support.id === open);
  const tone = (support: SupportRead) =>
    support.priority === "excluded" ? { color: MUTED } : undefined;
  return (
    <div style={PAGE}>
      {heading}
      <div ref={fit} style={{ containerType: "inline-size", marginBlockStart: -2 }}>
        <Table
          className="ko-table--list ko-table--stack"
          label={m["design.supports.table"]()}
          rows={supports}
          rowKey={(support) => support.id}
          {...(read.canWrite ? { onRowClick: (support: SupportRead) => setOpen(support.id) } : {})}
          columns={[
            {
              id: "support",
              header: m["design.supports.colSupport"](),
              width: "44%",
              cell: (support) => (
                <strong style={{ ...ROW, fontWeight: 600, ...tone(support) }}>
                  {supportName(m, support.id)}
                </strong>
              ),
            },
            {
              id: "priority",
              header: m["design.supports.colPriority"](),
              width: "16.5%",
              cell: (support) => (
                <span style={{ ...ROW, ...tone(support) }}>
                  {priorityWord(m, support.priority, version)}
                </span>
              ),
            },
            {
              id: "width",
              header: m["design.supports.colWidth"](),
              width: "14.6%",
              cell: (support) => (
                <span style={{ ...ROW, color: MUTED }}>
                  {m["design.supports.width"]({ width: support.width })}
                </span>
              ),
            },
            {
              id: "validates",
              header: m["design.supports.colValidates"]({ client }),
              cell: (support) => (
                <span style={{ ...ROW, ...tone(support) }}>
                  {narrow
                    ? support.clientValidates
                      ? m["design.supports.validatesOn"]({ client })
                      : m["design.supports.validatesOff"]({ client })
                    : support.clientValidates
                      ? m["design.supports.yes"]()
                      : m["design.supports.no"]()}
                </span>
              ),
            },
          ]}
        />
      </div>
      <p style={{ ...LEAD, fontSize: 14, marginBlockStart: -3 }}>{laterLine(m, supports)}</p>
      {!read.canWrite ? (
        <p style={{ ...LEAD, fontSize: 14 }}>{m["design.supports.readOnly"]()}</p>
      ) : null}
      {shown ? (
        <SupportSheet
          support={shown}
          supports={supports}
          version={version}
          client={client}
          onClose={() => setOpen(null)}
          onSave={onSave}
          m={m}
        />
      ) : null}
    </div>
  );
}
