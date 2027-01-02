import { bindMessages } from "@koklo/kit";
import { readOf, useModuleHost, useShell, type WidgetProps } from "@koklo/shell";
import { Button, EmptyState, Skeleton, useFormat } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import { deliveryMessages } from "../../messages.ts";
import type { OverviewRead } from "../../operations/overview.ts";
import { environmentName } from "../app/words.ts";

const BIG: CSSProperties = { margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: "-0.01em" };
const SOURCE: CSSProperties = { margin: "2px 0 10px", fontSize: 14, color: "var(--ko-muted)" };
const ROWS: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 6,
  margin: 0,
  padding: 0,
  listStyle: "none",
};
const ROW: CSSProperties = { display: "flex", alignItems: "center", gap: 8, fontSize: 15 };
const DOT: CSSProperties = { inlineSize: 8, blockSize: 8, borderRadius: 4, flex: "none" };

/**
 * The desktop's "Environnements" card (board FinBureauEnLigne): `v0.1.0 en ligne partout`, "Suivi depuis GitHub", and one
 * line per followed environment with what is online there. Reads `delivery.overview` with the window's very input, so
 * both share one read (KO-1280).
 */
export default function EnvironmentsCard({ emptyState, openEmptyStateAction }: WidgetProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(deliveryMessages, locale), [locale]);
  const host = useModuleHost();
  const { openApp } = useShell();
  const { projectId, onChanged } = host;
  const read = readOf(host);
  const [data, setData] = useState<OverviewRead | null>();
  const load = useCallback(() => {
    read<OverviewRead>("delivery.overview", { projectId }).then(setData, () => setData(null));
  }, [read, projectId]);
  useEffect(() => {
    load();
    return onChanged?.(load);
  }, [load, onChanged]);
  if (data === undefined) return <Skeleton />;
  if (data === null || !data.repository) {
    return (
      <EmptyState
        title={emptyState.message}
        {...(emptyState.actionLabel
          ? { actions: <Button onClick={openEmptyStateAction}>{emptyState.actionLabel}</Button> }
          : {})}
      />
    );
  }
  const followed = data.environments.filter((item) => item.trigger !== "none");
  const versions = new Set(followed.map((item) => item.current?.version ?? null));
  const top =
    followed.at(-1)?.current?.version ??
    followed.find((item) => item.current?.version)?.current?.version;
  const everywhere = top && versions.size === 1 && !versions.has(null);
  const liveSome = followed.find((item) => item.current?.version === top);
  const headline = everywhere
    ? m["delivery.widget.everywhere"]({ version: top })
    : top && liveSome
      ? m["delivery.widget.partly"]({
          version: top,
          environment: environmentName(m, liveSome).toLowerCase(),
        })
      : m["delivery.widget.nothing"]();
  return (
    <button
      type="button"
      onClick={() => openApp("delivery")}
      style={{ all: "unset", cursor: "pointer", display: "block", inlineSize: "100%" }}
    >
      <p style={BIG}>{headline}</p>
      <p style={SOURCE}>{m["delivery.widget.source"]()}</p>
      <ul style={ROWS}>
        {followed.map((item) => (
          <li key={item.id} style={ROW}>
            <span
              style={{
                ...DOT,
                background: item.current ? "var(--ko-green-text)" : "var(--ko-border-strong)",
              }}
            />
            {m["delivery.widget.row"]({
              environment: environmentName(m, item),
              state: item.current?.version
                ? m["delivery.widget.rowLive"]({ version: item.current.version })
                : m["delivery.widget.rowNone"](),
            })}
          </li>
        ))}
      </ul>
    </button>
  );
}
