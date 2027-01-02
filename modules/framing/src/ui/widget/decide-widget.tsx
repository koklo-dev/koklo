import { bindMessages } from "@koklo/kit";
import { readOf, useModuleHost, useShell, WidgetCount, type WidgetProps } from "@koklo/shell";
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

/** The framing folder's tile, as "To decide" draws it beside the features still to frame (board FinParBureauV2). */
const FOLDER_TILE: CSSProperties = {
  display: "inline-flex",
  flex: "none",
  alignItems: "center",
  justifyContent: "center",
  inlineSize: 36,
  blockSize: 36,
  boxSizing: "border-box",
  borderRadius: 10,
  border: "1px solid var(--ko-border)",
  background: "var(--ko-raised)",
  boxShadow: "var(--ko-shadow-segment)",
  color: "var(--ko-text)",
};

const TEXTS: CSSProperties = {
  position: "relative",
  insetBlockStart: -1,
  flex: 1,
  minInlineSize: 0,
  display: "flex",
  flexDirection: "column",
  lineHeight: 1.3,
};

/**
 * "To decide" on the project's desktop, for the version the desktop follows (KO-603): once the Functional spec is frozen
 * for a version the client has not been given, submitting it is what waits for the team (board FinCadrageBureau); it
 * opens the Versions app (KO-506) when the instance has it, else the window that says what it will hold. Before that,
 * the features planned for the version still to frame (board FinParBureauV2), which open the Functional spec on it.
 */
export default function DecideWidget({ emptyState }: WidgetProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(framingMessages, locale), [locale]);
  const { openApp, hasApp } = useShell();
  const host = useModuleHost();
  const { projectId, onChanged, version: followed } = host;
  // Shared with the desktop and the windows reading the same overview (KO-1280).
  const shared = readOf(host);
  const [data, setData] = useState<FramingOverview>();
  const read = useCallback(() => {
    // The current version's overview is the one the Framing tile reads: asked first, it is read once for both; the
    // followed version's is read only when it is another one.
    shared<FramingOverview>("framing.overview", { projectId })
      .then((current) =>
        !followed || current.version.number === followed
          ? current
          : shared<FramingOverview>("framing.overview", { projectId, version: followed }),
      )
      .then(setData, () => setData(undefined));
  }, [shared, projectId, followed]);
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
  const toFrame = data && !data.submittable ? data.toFrame : [];
  const items = data?.submittable || toFrame.length > 0 ? 1 : 0;
  return (
    <>
      <WidgetCount>{items}</WidgetCount>
      {toFrame.length > 0 ? (
        <button
          type="button"
          style={ROW}
          onClick={() =>
            openApp(
              hasApp("functional") ? "functional" : "framing.functional",
              `/?for=${encodeURIComponent(version)}`,
            )
          }
        >
          <span aria-hidden="true" style={FOLDER_TILE}>
            <Icon name="folder" size={18} />
          </span>
          <span style={TEXTS}>
            <strong style={{ fontWeight: 600 }}>
              {m["framing.decide.frame"]({ version, count: toFrame.length })}
            </strong>
            <span style={{ fontSize: 13, color: "var(--ko-muted)" }}>
              {m["framing.decide.frameDetail"]({ features: toFrame.join(", ") })}
            </span>
          </span>
          <Icon name="chevron_right" size={20} directional />
        </button>
      ) : data?.submittable ? (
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
