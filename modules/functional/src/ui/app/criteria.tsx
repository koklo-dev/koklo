import { IconButton } from "@koklo/ui";
import { type CSSProperties, type KeyboardEvent, useId, useRef, useState } from "react";
import { type Criterion, nextCriterionNumber } from "../../domain/spec.ts";
import type { Messages } from "./labels.ts";
import { BOX, FIELD, H2, NUMBER } from "./styles.ts";

const LINE: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 14,
  minBlockSize: 47.75,
  boxSizing: "border-box",
  padding: "6px 18px",
  borderBlockEnd: "1px solid var(--ko-border)",
  fontSize: 15,
  lineHeight: 1.5,
};
const TAG: CSSProperties = { ...NUMBER, flex: "0 0 22px" };
const TEXT: CSSProperties = {
  ...FIELD,
  flex: 1,
  minInlineSize: 0,
  fieldSizing: "content",
} as CSSProperties;

/** The acceptance criteria: one sentence each, edited in place, added, reordered and removed. */
export function Criteria({
  criteria,
  nextCriterion,
  editable,
  onChange,
  m,
}: {
  criteria: readonly Criterion[];
  nextCriterion: number;
  editable: boolean;
  onChange(criteria: Criterion[]): void;
  m: Messages;
}) {
  const [adding, setAdding] = useState("");
  const addId = useId();
  const add = useRef<HTMLInputElement>(null);
  const headingId = useId();
  // Numbers only go up, even for a criterion removed and added again before the save.
  const mark = useRef(nextCriterion);
  mark.current = nextCriterionNumber(criteria, Math.max(mark.current, nextCriterion));
  const nextId = `C${mark.current}`;
  const append = () => {
    const text = adding.trim();
    if (!text) return;
    onChange([...criteria, { id: nextId, text }]);
    setAdding("");
  };
  const move = (from: number, to: number) => {
    const next = [...criteria];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    onChange(next);
  };
  const enter = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    append();
  };
  return (
    <section aria-labelledby={headingId} style={{ display: "grid", gap: 10 }}>
      <h2 id={headingId} style={H2}>
        {m["functional.feature.criteria"]()}
      </h2>
      <div style={BOX}>
        <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {criteria.map((criterion, index) => (
            <li key={criterion.id} className="ko-reveal-row" style={LINE}>
              <span style={TAG}>{criterion.id}</span>
              {editable ? (
                <>
                  <textarea
                    rows={1}
                    aria-label={m["functional.feature.criterion"]({ id: criterion.id })}
                    value={criterion.text}
                    maxLength={1000}
                    onKeyDown={(event) => {
                      // A criterion is one sentence: no line break.
                      if (event.key === "Enter") event.preventDefault();
                    }}
                    onChange={(event) =>
                      onChange(
                        criteria.map((item) =>
                          item.id === criterion.id
                            ? { ...item, text: event.target.value.replace(/[\r\n]+/g, " ") }
                            : item,
                        ),
                      )
                    }
                    style={TEXT}
                  />
                  <span className="ko-reveal">
                    <IconButton
                      size="sm"
                      icon="arrow_upward"
                      label={m["functional.feature.moveUp"]({ id: criterion.id })}
                      disabled={index === 0}
                      onClick={() => move(index, index - 1)}
                    />
                    <IconButton
                      size="sm"
                      icon="arrow_downward"
                      label={m["functional.feature.moveDown"]({ id: criterion.id })}
                      disabled={index === criteria.length - 1}
                      onClick={() => move(index, index + 1)}
                    />
                    <IconButton
                      size="sm"
                      icon="close"
                      label={m["functional.feature.removeCriterion"]({ id: criterion.id })}
                      onClick={() => {
                        onChange(criteria.filter((item) => item.id !== criterion.id));
                        add.current?.focus();
                      }}
                    />
                  </span>
                </>
              ) : (
                <span>{criterion.text}</span>
              )}
            </li>
          ))}
        </ol>
        {editable ? (
          <div style={{ ...LINE, borderBlockEnd: 0 }}>
            <span style={TAG} aria-hidden="true">
              {nextId}
            </span>
            <label
              htmlFor={addId}
              style={{
                position: "absolute",
                inlineSize: 1,
                blockSize: 1,
                overflow: "hidden",
                clip: "rect(0 0 0 0)",
              }}
            >
              {m["functional.feature.newCriterion"]()}
            </label>
            <input
              ref={add}
              id={addId}
              value={adding}
              maxLength={1000}
              placeholder={m["functional.feature.newCriterion"]()}
              onChange={(event) => setAdding(event.target.value)}
              onKeyDown={enter}
              style={{ ...FIELD, flex: 1 }}
            />
            <IconButton
              size="sm"
              icon="add"
              label={m["functional.feature.addCriterion"]()}
              disabled={!adding.trim()}
              onClick={append}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
