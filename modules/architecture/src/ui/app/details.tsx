import type { DeliverableItemDetailProps } from "@koklo/shell";
import { DeliverableNotices } from "@koklo/ui";
import type { CSSProperties } from "react";
import { stepsOf } from "../../domain/architecture.ts";
import { Arrow, useSchema } from "./schema.tsx";

const SEQUENCE_TITLE: CSSProperties = {
  margin: "8px 0 0",
  fontSize: 15,
  fontWeight: 600,
  color: "var(--ko-koklo-text)",
};
const STEP: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "28px auto 1fr",
  alignItems: "center",
  gap: 12,
  padding: "10px 14px",
  borderBlockEnd: "1px solid var(--ko-border)",
};
const NUMBER: CSSProperties = { fontSize: 13, color: "var(--ko-muted)", textAlign: "end" };
const PARTICIPANT: CSSProperties = {
  display: "inline-block",
  padding: "2px 10px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 8,
  fontFamily: "var(--ko-font-mono)",
  fontSize: 13,
};
const LABEL: CSSProperties = { fontSize: 14 };
const MODE: CSSProperties = { fontSize: 13, color: "var(--ko-muted)" };

/**
 * Under a component's sheet (KO-1310): what the checks found about it, a component in no layer or a link to a
 * component that does not exist. Nothing when all is well.
 */
export function ComponentChecks({ item, t, call }: DeliverableItemDetailProps) {
  const { load } = useSchema(call);
  if (load.phase !== "ready") return null;
  const id = item.item.id;
  const { noLayer, unknownLinks } = load.schema.issues;
  const notices = [
    ...(noLayer.includes(id) ? [t("architecture.check.componentNoLayer")] : []),
    ...unknownLinks
      .filter((link) => link.from === id)
      .map((link) => t("architecture.check.unknownLink", link)),
  ];
  return <DeliverableNotices label={t("architecture.check.title")} notices={notices} />;
}

/**
 * Under a flow's sheet (KO-1310): what the checks found (a step to a component that does not exist), then the flow
 * drawn soberly as a sequence, one line a step: from → to, what passes, a dotted arrow when nobody waits.
 */
export function FlowSequence({ item, t, call }: DeliverableItemDetailProps) {
  const { load } = useSchema(call);
  const steps = stepsOf(item.data);
  const unknown =
    load.phase === "ready"
      ? load.schema.issues.unknownSteps.filter((issue) => issue.flow === item.item.id)
      : [];
  return (
    <>
      <DeliverableNotices
        label={t("architecture.check.title")}
        notices={unknown.map((issue) => t("architecture.check.unknownStepHere", issue))}
      />
      {steps.length > 0 ? (
        <section aria-label={t("architecture.flow.sequence")} style={{ display: "grid", gap: 8 }}>
          <h2 style={SEQUENCE_TITLE}>{t("architecture.flow.sequence")}</h2>
          <ol style={{ margin: 0, padding: 0 }}>
            {steps.map((step, index) => (
              <li
                key={`${step.from}>${step.to}>${step.label}`}
                style={{ ...STEP, listStyle: "none" }}
              >
                <span style={NUMBER}>{index + 1}</span>
                <span style={{ display: "inline-flex", alignItems: "center" }}>
                  <span style={PARTICIPANT}>{step.from}</span>
                  <Arrow async={step.async === true} />
                  <span style={PARTICIPANT}>{step.to}</span>
                </span>
                <span style={{ display: "grid", gap: 2 }}>
                  <span style={LABEL}>{step.label}</span>
                  {step.async ? <span style={MODE}>{t("architecture.mode.async")}</span> : null}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </>
  );
}
