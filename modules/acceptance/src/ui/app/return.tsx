import { WindowBreadcrumb } from "@koklo/shell";
import { Button, IconButton, SkeletonList } from "@koklo/ui";
import type { CSSProperties } from "react";
import type { ReturnRead } from "../../operations/returns-list.ts";
import type { Messages } from "./acceptance-screen.tsx";
import { ReturnClass } from "./classify.tsx";
import { usePageRead } from "./read.ts";
import { foundByText } from "./returns.tsx";
import { ALERT, CENTER, H1, LEAD, NOTICE_TITLE } from "./styles.ts";
import { clientName } from "./words.ts";

const COLUMN: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 18,
  maxInlineSize: 960,
};
const HEAD_ROW: CSSProperties = { display: "flex", alignItems: "center", gap: 14 };
const WORDS: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 2,
  boxSizing: "border-box",
  padding: "15px 16px 13px",
  border: "1px solid var(--ko-border)",
  borderRadius: 16,
};

/**
 * A return found while reviewing or by a scenario (KO-1007): its title, who found it and its group, its words, and its
 * classification (Koklo's card, or its class's banner). A client's return opens her trial's page instead.
 */
export function ReturnView({ id, onReturns, m }: { id: string; onReturns(): void; m: Messages }) {
  const { state, reload } = usePageRead<ReturnRead>("acceptance.return", { return: id });
  const data = state.kind === "read" ? state.data : undefined;
  const trail = (
    <WindowBreadcrumb
      label={m["acceptance.trail.label"]()}
      items={[
        { id: "returns", label: m["acceptance.trail.returns"](), onSelect: onReturns },
        ...(data ? [{ id: "return", label: data.return.title }] : []),
      ]}
    />
  );
  if (state.kind === "loading") {
    return (
      <>
        {trail}
        <SkeletonList label={m["acceptance.load.loading"]()} />
      </>
    );
  }
  if (!data) {
    return (
      <>
        {trail}
        {state.kind === "failed" && state.key === "acceptance.error.noReturn" ? (
          <div style={CENTER}>
            <h1 style={NOTICE_TITLE}>{m["acceptance.returns.notFound"]()}</h1>
            <Button variant="primary" onClick={onReturns}>
              {m["acceptance.returns.back"]()}
            </Button>
          </div>
        ) : (
          <div role="alert" style={ALERT}>
            <span>{m["acceptance.returns.readFailed"]()}</span>
            <Button onClick={reload}>{m["acceptance.load.retry"]()}</Button>
          </div>
        )}
      </>
    );
  }
  const row = data.return;
  const lead = [foundByText(m, row), ...(row.group ? [row.group.title] : [])].join(" · ");
  return (
    <div style={COLUMN}>
      {trail}
      <div style={HEAD_ROW}>
        <IconButton
          icon="chevron_left"
          directional
          variant="outline"
          label={m["acceptance.returns.back"]()}
          onClick={onReturns}
        />
        <div style={{ display: "flex", flexDirection: "column", gap: 2, minInlineSize: 0 }}>
          <h1 style={H1}>{row.title}</h1>
          <p style={LEAD}>{lead}</p>
        </div>
      </div>
      {row.words ? (
        <div style={WORDS}>
          <p style={{ ...LEAD, fontSize: 14 }}>
            {m["acceptance.returns.wrote"]({
              name: row.foundBy ?? m["acceptance.returns.someone"](),
            })}
          </p>
          <p style={{ margin: 0, fontSize: 16, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {row.words}
          </p>
        </div>
      ) : null}
      <ReturnClass detail={data} client={clientName(m, null)} onDone={reload} m={m} />
    </div>
  );
}
