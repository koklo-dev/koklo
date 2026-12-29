import { ElementsTable } from "./elements.tsx";
import type { Messages } from "./parts.tsx";
import { GOAL, H1, PAGE, PILL, TITLE } from "./styles.ts";

/**
 * "Plus tard" (board FinParPlusTard, KO-602): the title, "sans version", what the page is for, then the elements planned
 * for no version, where each comes from, "Sans version" as their state, and how to place one in a version.
 */
export function LaterPage({ m }: { m: Messages }) {
  return (
    <div style={PAGE}>
      <div>
        <div style={TITLE}>
          <h1 style={H1}>{m["versions.later.title"]()}</h1>
          <span style={PILL}>{m["versions.later.chip"]()}</span>
        </div>
        <p style={GOAL}>{m["versions.later.lead"]()}</p>
      </div>
      <ElementsTable version={null} m={m} />
    </div>
  );
}
