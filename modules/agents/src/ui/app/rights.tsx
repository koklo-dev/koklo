import { readOf, useModuleHost } from "@koklo/shell";
import { Button, SkeletonList, Table, type TableColumn } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import type { RightAnswer, RightsRead } from "../../domain/agents.ts";
import type { Messages } from "./agents-screen.tsx";
import { ALERT, H1, LEAD, SMALL } from "./styles.ts";

/** A row's words: the board's 15 px, with the height of its rows. */
const CELL: CSSProperties = { display: "inline-block", fontSize: 15, paddingBlock: 3.5 };

type Read =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | { readonly kind: "read"; readonly data: RightsRead };

/** `agents.rights`: the roles' answers, read again when something changed (a role's definition does not, often). */
function useRights() {
  const host = useModuleHost();
  const { onChanged } = host;
  const read = readOf(host);
  const [state, setState] = useState<Read>({ kind: "loading" });
  const latest = useRef(0);
  const reload = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    read<RightsRead>("agents.rights", {}).then(
      (data) => mine === latest.current && setState({ kind: "read", data }),
      () =>
        mine === latest.current &&
        setState((before) => (before.kind === "read" ? before : { kind: "failed" })),
    );
  }, [read]);
  useEffect(() => reload(), [reload]);
  useEffect(() => onChanged?.(reload), [onChanged, reload]);
  return { state, reload };
}

/** `Oui`, `Non` greyed, and `Jamais` in red for what no agent does whatever the role. */
function answerStyle(answer: RightAnswer): CSSProperties {
  if (answer === "never") return { color: "var(--ko-danger-text)", fontWeight: 600 };
  if (answer === "no") return { color: "var(--ko-muted)" };
  return {};
}

/**
 * The agents' rights (KO-911, board FinAgentsDroits): an agent has none of its own, it takes its person's. One row per
 * gesture, one column per group of roles giving the same answers, derived from the roles themselves; merging, freezing
 * and signing read `Jamais` for every role.
 */
export function RightsPage({ m }: { m: Messages }) {
  const { state, reload } = useRights();
  const title = m["agents.rights.title"]();
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 2, maxInlineSize: 900 }}>
        <h1 style={H1}>{title}</h1>
        <p style={LEAD}>{m["agents.rights.lead"]()}</p>
      </div>
      {state.kind === "loading" ? (
        <SkeletonList label={m["agents.load.loading"]()} />
      ) : state.kind === "failed" ? (
        <div role="alert" style={ALERT}>
          <span>{m["agents.rights.failed"]()}</span>
          <Button onClick={reload}>{m["agents.load.retry"]()}</Button>
        </div>
      ) : (
        <div style={{ maxInlineSize: 900 }}>
          <Table<RightsRead["rows"][number]>
            className="ko-table--list ko-table--stack"
            label={title}
            rows={state.data.rows}
            rowKey={(row) => row.id}
            columns={[
              {
                id: "gesture",
                header: <span>{m["agents.rights.gesture"]()}</span>,
                width: "47%",
                cell: (row) => <span style={CELL}>{m[`agents.rightRow.${row.id}`]()}</span>,
              },
              ...state.data.columns.map(
                (column): TableColumn<RightsRead["rows"][number]> => ({
                  id: column.roles.join("-"),
                  header: (
                    <span>
                      {column.roles.map((role) => m["agents.word.role"]({ role })).join(", ")}
                    </span>
                  ),
                  cell: (row) => {
                    const answer = column.answers[row.id];
                    return (
                      <span style={{ ...CELL, ...answerStyle(answer) }}>
                        {m["agents.rights.answer"]({ answer })}
                      </span>
                    );
                  },
                }),
              ),
            ]}
          />
        </div>
      )}
      <p style={{ ...SMALL, fontSize: 13, paddingInlineStart: 4 }}>{m["agents.rights.footer"]()}</p>
    </>
  );
}
