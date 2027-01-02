import { useShell } from "@koklo/shell";
import { Button } from "@koklo/ui";
import type { OverviewRead } from "../../operations/overview.ts";
import { FACT_LABEL, FACT_VALUE, FACTS, H1, HEAD, LEAD } from "./styles.ts";
import { environmentName, type Messages } from "./words.ts";

/** Settings, where the repository and the GitHub App are managed. */
const SETTINGS_APP = "settings";

/**
 * Raccordement (board FinLivraisonRaccordement): the repository Koklo follows, what it reads of GitHub, the one thing it
 * writes (`koklo/version`), what it never does (merge, deploy, read secrets), and the environments it follows.
 */
export function WiringPage({ data, m }: { data: OverviewRead; m: Messages }) {
  const { openApp, hasApp } = useShell();
  const list = data.environments
    .filter((item) => item.trigger !== "none")
    .map((item) =>
      m["delivery.wiring.trigger"]({
        name: environmentName(m, item),
        trigger: item.trigger,
        branch: item.branch ?? "",
      }),
    )
    .join(", ");
  const rows: readonly (readonly [string, string])[] = [
    [
      m["delivery.wiring.repository"](),
      data.repository
        ? m["delivery.wiring.repositoryValue"]({ repository: data.repository })
        : m["delivery.wiring.noRepository"](),
    ],
    [m["delivery.wiring.reads"](), m["delivery.wiring.readsValue"]()],
    [m["delivery.wiring.writes"](), m["delivery.wiring.writesValue"]()],
    [m["delivery.wiring.never"](), m["delivery.wiring.neverValue"]()],
    [
      m["delivery.wiring.environments"](),
      data.source === "technical"
        ? m["delivery.wiring.environmentsTechnical"]({ list })
        : m["delivery.wiring.environmentsDefault"](),
    ],
    [m["delivery.wiring.report"](), m["delivery.wiring.reportValue"]()],
  ];
  return (
    <>
      <div style={HEAD}>
        <h1 style={H1}>{m["delivery.wiring.title"]()}</h1>
        <p style={LEAD}>{m["delivery.wiring.lead"]()}</p>
      </div>
      <dl style={FACTS}>
        {rows.map(([label, value], index) => {
          const last = index === rows.length - 1 ? { borderBlockEnd: 0 } : {};
          return (
            <div key={label} style={{ display: "contents" }}>
              <dt style={{ ...FACT_LABEL, ...last }}>{label}</dt>
              <dd style={{ ...FACT_VALUE, ...last }}>{value}</dd>
            </div>
          );
        })}
      </dl>
      {hasApp(SETTINGS_APP) ? (
        <div>
          <Button onClick={() => openApp(SETTINGS_APP)}>{m["delivery.wiring.manage"]()}</Button>
        </div>
      ) : null}
    </>
  );
}
