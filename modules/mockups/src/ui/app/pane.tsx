import { Tabs } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useState } from "react";
import type { MockupScreen } from "../../domain/screens.ts";
import { capitalized, type Messages } from "./words.ts";

/** The pane's width beside the canvas (board FinMaquettesADessiner: 310 px). */
export const PANE_WIDTH = 310;

export type Tab = "agent" | "retouch" | "comments";

const NOTE: CSSProperties = {
  margin: 0,
  fontSize: 14,
  lineHeight: "20px",
  color: "var(--ko-muted)",
};

/**
 * The screen's pane: the tabs "Agent", "Retouche" and "Avis" (board FinMaquettesADessiner). Beside the canvas it is the
 * window's end column, under its title bar's line (rule "one window, one block"); in a narrow window it comes under the
 * canvas. Retouche (KO-807) and Avis (KO-809) say what they will hold until then; `Demander une retouche` (KO-806)
 * opens Retouche.
 */
export function ScreenPane({
  screen,
  client,
  inline,
  agent,
  footer,
  m,
}: {
  screen: MockupScreen;
  client: string;
  inline: boolean;
  /**
   * The Agent tab: what the agent reads before drawing (KO-804), the drawing in progress (KO-804), or who drew a drawn
   * screen and Koklo's check of it (KO-803, KO-806).
   */
  agent: ReactNode;
  /**
   * Under the Agent tab, at the pane's foot: the local agents and the buttons that start a drawing (KO-804), or those
   * that send a drawn screen to the client (KO-806), given a way to open another tab (`Demander une retouche`).
   */
  footer?: ReactNode | ((open: (tab: Tab) => void) => ReactNode);
  m: Messages;
}) {
  const [tab, setTab] = useState<Tab>("agent");
  return (
    <aside
      aria-label={m["mockups.pane.label"]({ id: screen.id })}
      style={{
        display: "flex",
        flexDirection: "column",
        flex: inline ? "0 0 auto" : 1,
        minBlockSize: 0,
        overflow: inline ? "visible" : "auto",
        ...(inline ? { borderBlockStart: "1px solid var(--ko-border)" } : {}),
      }}
    >
      {/* The window's title bar runs on above the pane, as the boards draw it. */}
      {inline ? null : (
        <div
          aria-hidden="true"
          style={{ flex: "0 0 auto", blockSize: 65, borderBlockEnd: "1px solid var(--ko-border)" }}
        />
      )}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: inline ? "0 0 auto" : 1,
          minBlockSize: 0,
          padding: "16px 18px 16px",
        }}
      >
        <Tabs
          label={m["mockups.pane.tabs"]()}
          appearance="segmented"
          listClassName="ko-segmented--bar"
          value={tab}
          onValueChange={(value) => setTab(value as Tab)}
          items={[
            {
              value: "agent",
              label: m["mockups.tab.agent"](),
              content: agent,
            },
            {
              value: "retouch",
              label: m["mockups.tab.retouch"](),
              content: <p style={NOTE}>{m["mockups.retouch.nothing"]()}</p>,
            },
            {
              value: "comments",
              label: m["mockups.tab.comments"](),
              content: (
                <p style={NOTE}>{m["mockups.comments.none"]({ client: capitalized(client) })}</p>
              ),
            },
          ]}
        />
        {footer && tab === "agent" ? (
          <div style={{ marginBlockStart: inline ? 24 : "auto", paddingBlockStart: 16 }}>
            {typeof footer === "function" ? footer(setTab) : footer}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
