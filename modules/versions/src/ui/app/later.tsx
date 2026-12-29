import type { CSSProperties } from "react";
import type { VersionsList } from "./list.ts";
import type { Messages } from "./parts.tsx";
import { GOAL, H1, LEAD, PILL, TITLE } from "./styles.ts";

const PAGE: CSSProperties = {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 24,
  minBlockSize: "100%",
  padding: "32px clamp(16px, 4cqi, 40px) 24px",
};

/**
 * "Plus tard" (board FinParPlusTard), what KO-601 gives of it: the title, "sans version", what the page is for and how
 * many ideas wait without a version. KO-602 adds the table of those elements and where each comes from.
 */
export function LaterPage({ list, m }: { list: VersionsList; m: Messages }) {
  return (
    <div style={PAGE}>
      <div>
        <div style={TITLE}>
          <h1 style={H1}>{m["versions.later.title"]()}</h1>
          <span style={PILL}>{m["versions.later.chip"]()}</span>
        </div>
        <p style={GOAL}>{m["versions.later.lead"]()}</p>
      </div>
      <p style={{ margin: 0, fontSize: 15 }}>{m["versions.later.count"]({ count: list.later })}</p>
      <p style={LEAD}>{m["versions.later.closing"]()}</p>
    </div>
  );
}
