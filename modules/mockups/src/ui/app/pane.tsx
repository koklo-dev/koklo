import { Tabs } from "@koklo/ui";
import { type CSSProperties, type ReactNode, useState } from "react";
import type { MockupScreen } from "../../domain/screens.ts";
import { capitalized, type Messages } from "./words.ts";

/** The pane's width beside the canvas (board FinMaquettesADessiner: 310 px). */
export const PANE_WIDTH = 310;

type Tab = "agent" | "retouch" | "comments";

const H2: CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600, lineHeight: "22px" };
const NOTE: CSSProperties = {
  margin: 0,
  fontSize: 14,
  lineHeight: "20px",
  color: "var(--ko-muted)",
};
const ITEM: CSSProperties = { margin: 0, fontSize: 14, fontWeight: 600, lineHeight: "18px" };
const ITEM_LINE: CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: "17px",
  color: "var(--ko-muted)",
};

/**
 * What the agent reads before drawing (the Agent tab of a screen to draw). KO-804 fills it with the charte's validation,
 * the screen's data and the local agents, with the buttons that start a drawing (KO-805); KO-801 shows what
 * it reads.
 */
function AgentTab({ screen, m }: { screen: MockupScreen; m: Messages }) {
  const items = [
    { id: "charte", title: m["mockups.agent.charte"]() },
    {
      id: "features",
      title: m["mockups.agent.features"](),
      line:
        screen.features.length > 0
          ? m["mockups.agent.featuresLine"]({ features: screen.features.join(", ") })
          : undefined,
    },
    { id: "data", title: m["mockups.agent.data"]() },
    {
      id: "neighbours",
      title: m["mockups.agent.neighbours"](),
      line: m["mockups.agent.neighboursLine"](),
    },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", marginBlockStart: -2 }}>
      <h2 style={H2}>{m["mockups.agent.title"]()}</h2>
      <p style={{ ...NOTE, marginBlockStart: 5 }}>{m["mockups.agent.reads"]()}</p>
      <ul
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 9,
          margin: "15px 0 0",
          padding: 0,
          listStyle: "none",
        }}
      >
        {items.map((item) => (
          <li
            key={item.id}
            style={{ display: "flex", flexDirection: "column", gap: 0, minBlockSize: 35 }}
          >
            <span style={ITEM}>{item.title}</span>
            {item.line ? <span style={ITEM_LINE}>{item.line}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The screen's pane: the tabs "Agent", "Retouche" and "Avis" (board FinMaquettesADessiner). Beside the canvas it is the
 * window's end column, under its title bar's line (rule "one window, one block"); in a narrow window it comes under the
 * canvas. Retouche (KO-807) and Avis (KO-809) say what they will hold until then.
 */
export function ScreenPane({
  screen,
  client,
  inline,
  review,
  m,
}: {
  screen: MockupScreen;
  client: string;
  inline: boolean;
  /** The Agent tab of a drawn screen: Koklo's check (KO-803); who drew it and the buttons come with KO-806. */
  review?: ReactNode;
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
      <div style={{ padding: "16px 18px 20px" }}>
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
              content: review ?? <AgentTab screen={screen} m={m} />,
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
      </div>
    </aside>
  );
}
