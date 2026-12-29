import { bindMessages } from "@koklo/kit";
import { useModuleHost, useShell, WidgetCount, type WidgetProps } from "@koklo/shell";
import { AppTile, Icon, useFormat } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import { DELIVERABLE_LOOKS } from "../../domain/deliverables.ts";
import { framingMessages } from "../../messages.ts";
import type { FramingOverview } from "../../operations/overview.ts";

const ROW: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 12,
  inlineSize: "100%",
  padding: "9px 0",
  border: 0,
  background: "transparent",
  color: "var(--ko-text)",
  font: "inherit",
  textAlign: "start",
  cursor: "pointer",
};

/**
 * "To decide" on the project's desktop (board FinCadrageBureau): once the Functional spec is frozen for a version the
 * client has not been given, submitting it is what waits for the team. It opens the Versions app (KO-506) when the
 * instance has it, else the window that says what it will hold.
 */
export default function DecideWidget({ emptyState }: WidgetProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(framingMessages, locale), [locale]);
  const { openApp, hasApp } = useShell();
  const host = useModuleHost();
  const { projectId, call, onChanged } = host;
  const [data, setData] = useState<FramingOverview>();
  const read = useCallback(() => {
    call<FramingOverview>("framing.overview", { projectId }).then(setData, () =>
      setData(undefined),
    );
  }, [call, projectId]);
  useEffect(() => {
    read();
    // Read again after a change made in a window here, and when the person comes back to the page.
    window.addEventListener("focus", read);
    const stop = onChanged?.(read);
    return () => {
      window.removeEventListener("focus", read);
      stop?.();
    };
  }, [read, onChanged]);
  const version = data?.version.number ?? "";
  const items = data?.submittable ? 1 : 0;
  return (
    <>
      <WidgetCount>{items}</WidgetCount>
      {data?.submittable ? (
        <button
          type="button"
          style={ROW}
          onClick={() => openApp(hasApp("versions") ? "versions" : "framing.versions")}
        >
          <AppTile color="red" icon={DELIVERABLE_LOOKS.versions.icon} size={36} />
          <span
            style={{
              flex: 1,
              minInlineSize: 0,
              display: "flex",
              flexDirection: "column",
              lineHeight: 1.3,
            }}
          >
            <strong style={{ fontWeight: 600 }}>
              {m["framing.decide.submit"]({
                version,
                client: data.client ?? m["framing.decide.theClient"](),
              })}
            </strong>
            <span style={{ fontSize: 13, color: "var(--ko-muted)" }}>
              {m["framing.decide.detail"]({ version, count: data.frozen })}
            </span>
          </span>
          <Icon name="chevron_right" size={20} directional />
        </button>
      ) : (
        <p style={{ margin: 0, color: "var(--ko-muted)" }}>{emptyState.message}</p>
      )}
    </>
  );
}
