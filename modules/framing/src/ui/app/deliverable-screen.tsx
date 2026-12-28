import { bindMessages } from "@koklo/kit";
import type { AppWindowProps } from "@koklo/shell";
import { Icon, useFormat } from "@koklo/ui";
import { type CSSProperties, useMemo } from "react";
import {
  DELIVERABLE_LOOKS,
  FRAMING_DELIVERABLES,
  type FramingDeliverable,
} from "../../domain/deliverables.ts";
import { framingMessages } from "../../messages.ts";

const PAGE: CSSProperties = {
  blockSize: "100%",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: 10,
  padding: 24,
  textAlign: "center",
  color: "var(--ko-muted)",
};

/** A deliverable whose app is not built yet: what it will describe (the empty state of the boards' deliverables). */
export default function DeliverableScreen({ appKey }: AppWindowProps) {
  const { locale } = useFormat();
  const m = useMemo(() => bindMessages(framingMessages, locale), [locale]);
  const id = FRAMING_DELIVERABLES.find((item) => appKey === `framing.${item}`) ?? "functional";
  const look = DELIVERABLE_LOOKS[id satisfies FramingDeliverable];
  return (
    <div style={PAGE}>
      <span
        aria-hidden="true"
        className="ko-app-tile"
        data-tile-color={look.color}
        style={
          {
            "--ko-tile-to": look.color,
            inlineSize: 68,
            blockSize: 68,
            borderRadius: 20,
          } as CSSProperties
        }
      >
        <Icon name={look.icon} size={32} />
      </span>
      <h2 style={{ margin: "10px 0 0", fontSize: 24, color: "var(--ko-text)" }}>
        {m[`framing.title.${id}`]()}
      </h2>
      <p style={{ margin: 0, maxInlineSize: 440 }}>{m[`framing.lead.${id}`]()}</p>
      <p style={{ margin: 0, fontSize: 13 }}>{m["framing.overview.coming"]()}</p>
    </div>
  );
}
