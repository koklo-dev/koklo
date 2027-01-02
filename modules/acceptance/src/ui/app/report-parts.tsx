/** What the client signs and the report's four conditions (KO-1009), with her signature once she signed (KO-1010). */
import { Icon, useFormat } from "@koklo/ui";
import type { CSSProperties } from "react";
import type { ReportRead } from "../../operations/report.ts";
import type { Messages } from "./acceptance-screen.tsx";

type Condition = ReportRead["conditions"][number];
type Content = ReportRead["content"];
type Signature = NonNullable<ReportRead["signature"]>;

const CARD: CSSProperties = {
  boxSizing: "border-box",
  padding: "19px 22px 18px",
  border: "1px solid var(--ko-border)",
  borderRadius: 16,
  marginBlockStart: 17,
};
const KICKER: CSSProperties = { margin: 0, fontSize: 13, color: "var(--ko-muted)" };
const PRODUCT: CSSProperties = {
  margin: "14px 0 14px",
  fontSize: 20,
  fontWeight: 600,
  lineHeight: "26px",
};
const ROWS: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "214px minmax(0, 1fr)",
  margin: 0,
};
const ROW: CSSProperties = {
  margin: 0,
  padding: "9px 0",
  borderBlockStart: "1px solid var(--ko-border)",
  fontSize: 15,
  lineHeight: "22px",
};
const CONDITIONS: CSSProperties = {
  listStyle: "none",
  margin: "16px 0 0",
  padding: 0,
  border: "1px solid var(--ko-border)",
  borderRadius: 16,
  overflow: "hidden",
};
const CONDITION: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  padding: "9px 18px",
  fontSize: 15,
  lineHeight: "22px",
};
const VALUE: CSSProperties = {
  fontSize: 14,
  fontVariantNumeric: "tabular-nums",
  color: "var(--ko-muted)",
};

/** `1 problème à corriger, 1 corrigé, 1 demande`, then the minor defects left to fix after. */
function returnsLine(m: Messages, content: Content): string {
  const { toFix, fixed, changes } = content.returns;
  const parts = [
    ...(toFix > 0 ? [m["acceptance.report.toFix"]({ count: toFix })] : []),
    ...(fixed > 0
      ? [
          toFix > 0
            ? m["acceptance.report.fixed"]({ count: fixed })
            : m["acceptance.report.fixedAlone"]({ count: fixed }),
        ]
      : []),
    ...(changes > 0
      ? [
          content.returns.changesIn
            ? m["acceptance.report.changesIn"]({
                count: changes,
                version: content.returns.changesIn,
              })
            : m["acceptance.report.changes"]({ count: changes }),
        ]
      : []),
  ];
  return parts.length > 0 ? parts.join(", ") : m["acceptance.report.noReturn"]();
}

/** A condition's words and its value (`7 sur 12`, `TK-115 en cours`, `Écrites par Koklo`). */
function conditionWords(m: Messages, condition: Condition, client: string) {
  switch (condition.id) {
    case "trials":
      return {
        label: m["acceptance.report.condTrials"]({ total: condition.total, client }),
        value: m["acceptance.report.count"]({ passed: condition.played, total: condition.total }),
      };
    case "blocking":
      return {
        label: m["acceptance.report.condBlocking"](),
        value: condition.ticket
          ? m["acceptance.report.ticket"]({
              ticket: condition.ticket,
              state: condition.state ?? "to_do",
            })
          : condition.count > 0
            ? m["acceptance.report.blockingCount"]({ count: condition.count })
            : condition.toClassify > 0
              ? m["acceptance.report.toClassify"]({ count: condition.toClassify })
              : m["acceptance.report.noBlocking"](),
      };
    case "checks":
      return {
        label: m["acceptance.report.condChecks"](),
        value: m["acceptance.report.count"]({ passed: condition.passed, total: condition.total }),
      };
    default:
      return {
        label: m["acceptance.report.condNotes"](),
        value: m["acceptance.report.notesBy"]({ by: condition.by ?? "none" }),
      };
  }
}

/** What the client signs (`Ce que Marie signe`): the product and version, what was tried, the result, the returns, who signs. */
export function SignedCard({
  content,
  client,
  signature = null,
  m,
}: {
  content: Content;
  client: string;
  /** Her decision once she signed (KO-1010): the Signature row then says who signed, when and how. */
  signature?: Signature | null;
  m: Messages;
}) {
  const format = useFormat();
  const day = (value: string) => format.calendarDate(value, { day: "numeric", month: "short" });
  const rows: [string, string, string?][] = [
    [
      m["acceptance.report.tried"](),
      m["acceptance.report.triedValue"]({
        version: content.version,
        from: day(content.startsOn),
        to: day(content.endsOn),
      }),
    ],
    [
      m["acceptance.report.result"](),
      content.checks.passed === content.checks.total && content.trials.total > 0
        ? m["acceptance.report.resultAll"]({
            passed: content.checks.passed,
            trials: content.trials.total,
            client,
          })
        : m["acceptance.report.resultValue"]({
            passed: content.checks.passed,
            total: content.checks.total,
            final: content.checks.passed === content.checks.total ? "yes" : "no",
          }),
    ],
    [
      m["acceptance.report.returns"](),
      returnsLine(m, content),
      content.minor.length > 0
        ? m["acceptance.report.minor"]({ titles: content.minor.join(" · ") })
        : undefined,
    ],
    [
      m["acceptance.report.signature"](),
      signature
        ? m["acceptance.report.signedBy"]({
            name: signature.by ?? content.signer?.name ?? client,
            date: format.date(signature.at, { day: "numeric", month: "long" }),
            decision: signature.decision,
            words: signature.words.split(/\r?\n/).filter(Boolean).join(" · "),
          })
        : content.signer
          ? m["acceptance.report.signer"]({
              name: content.signer.name,
              company: content.signer.company ?? "none",
            })
          : m["acceptance.report.nobody"](),
    ],
  ];
  return (
    <section style={CARD} aria-labelledby="acceptance-report-product">
      <p style={KICKER}>{m["acceptance.report.signs"]({ client })}</p>
      <h2 id="acceptance-report-product" style={PRODUCT}>
        {content.project
          ? m["acceptance.report.product"]({ project: content.project, version: content.version })
          : m["acceptance.report.productBare"]({ version: content.version })}
      </h2>
      <dl style={ROWS}>
        {rows.map(([label, value, more]) => (
          <div key={label} style={{ display: "contents" }}>
            <dt style={{ ...ROW, fontWeight: 600 }}>{label}</dt>
            <dd style={{ ...ROW, color: "var(--ko-muted)" }}>
              {value}
              {more ? (
                <span style={{ display: "block", color: "var(--ko-muted)" }}>{more}</span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The four conditions, a clock while one waits and a green check once met, each with its value. */
export function ConditionList({
  conditions,
  client,
  m,
}: {
  conditions: readonly Condition[];
  client: string;
  m: Messages;
}) {
  return (
    <ul style={CONDITIONS} aria-label={m["acceptance.report.conditions"]()}>
      {conditions.map((condition, index) => {
        const words = conditionWords(m, condition, client);
        return (
          <li
            key={condition.id}
            style={
              index === 0
                ? CONDITION
                : { ...CONDITION, borderBlockStart: "1px solid var(--ko-border)" }
            }
          >
            <Icon
              name={condition.met ? "check_circle" : "schedule"}
              size={20}
              style={{
                color: condition.met ? "var(--ko-green-text)" : "var(--ko-muted)",
                flex: "none",
              }}
            />
            <span className="ko-visually-hidden">
              {condition.met ? m["acceptance.report.met"]() : m["acceptance.report.waits"]()}
            </span>
            <span style={{ flex: 1, fontWeight: 600 }}>{words.label}</span>
            <span style={VALUE}>{words.value}</span>
          </li>
        );
      })}
    </ul>
  );
}
