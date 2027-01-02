import { type DeliverableItemPageProps, WindowPane } from "@koklo/shell";
import {
  Button,
  DeliverableNotices,
  DiagramCanvas,
  DiagramLines,
  DiagramPanel,
  DiagramPanelPart,
  DiagramTag,
} from "@koklo/ui";
import { useState } from "react";
import { participantsOf } from "../../deliverable.ts";
import { stepsOf } from "../../domain/architecture.ts";
import { ItemFile } from "./component-panel.tsx";
import { layoutSequence } from "./layout.ts";
import { componentsOf, useSchema } from "./schema.tsx";

/**
 * A flow's page, redone on boards DaArchiFlux and DaArchiFluxYaml: the flow drawn as a sequence, its participants
 * left to right with their lifelines, each step a numbered arrow (dashed for an answer or when nobody waits), its cases
 * framed as `alt`; `Fiche du flux` opens its sheet and its YAML beside it.
 */
export function FlowPage({ item, t, call, place, go, actions }: DeliverableItemPageProps) {
  const { load } = useSchema(call);
  const [sheetOpen, setSheetOpen] = useState(place.yaml);
  const steps = stepsOf(item.data);
  const participants = participantsOf(item.data);
  const drawing = layoutSequence(participants, steps);
  const schema = load.phase === "ready" ? load.schema : null;
  const component = (id: string) =>
    schema ? componentsOf(schema).find((entry) => entry.id === id) : undefined;
  const unknown = schema
    ? schema.issues.unknownSteps.filter((issue) => issue.flow === item.item.id)
    : [];
  const line = (x1: number, x2: number, y: number) =>
    [
      [x1, y],
      [x2 + (x2 > x1 ? -2 : 2), y],
    ] as const;

  return (
    <div className="ko-deliverable-canvas">
      <h1 className="ko-visually-hidden">{item.item.title}</h1>
      {unknown.length > 0 ? (
        <DeliverableNotices
          label={t("architecture.check.title")}
          notices={unknown.map((issue) => t("architecture.check.unknownStepHere", issue))}
        />
      ) : null}
      <DiagramCanvas
        width={drawing.width}
        height={drawing.height}
        labels={{
          canvas: t("architecture.flow.canvas", { flow: item.item.title }),
          zoomIn: t("architecture.diagram.zoomIn"),
          zoomOut: t("architecture.diagram.zoomOut"),
          fit: t("architecture.diagram.fit"),
          zoom: (percent) => t("architecture.diagram.zoom", { percent }),
          minimap: t("architecture.diagram.minimap"),
        }}
        summary={t("architecture.flow.summary", {
          flow: item.item.id,
          participants: participants.length,
          messages: steps.length,
        })}
        tools={
          <>
            {actions}
            <Button
              size="sm"
              icon="contact_page"
              variant={sheetOpen ? "primary" : "secondary"}
              aria-pressed={sheetOpen}
              onClick={() => setSheetOpen(!sheetOpen)}
            >
              {t("architecture.flow.sheet")}
            </Button>
          </>
        }
      >
        <DiagramLines
          width={drawing.width}
          height={drawing.height}
          lines={[
            ...drawing.lanes.map((lane) => ({
              id: `life:${lane.id}`,
              points: [
                [lane.x, drawing.top + 44],
                [lane.x, drawing.bottom],
              ] as const,
              dashed: true,
              thin: true,
            })),
            ...drawing.messages
              .filter((message) => message.from >= 0 && message.to >= 0)
              .map((message) => ({
                id: `step:${message.number}`,
                points: line(
                  drawing.lanes[message.from]?.x ?? 0,
                  drawing.lanes[message.to]?.x ?? 0,
                  message.y,
                ),
                dashed: message.dashed,
                arrow: true,
              })),
          ]}
        />
        {drawing.frame ? (
          <div
            className="ko-diagram-frame"
            style={{
              insetInlineStart: drawing.frame.x,
              insetBlockStart: drawing.frame.y,
              inlineSize: drawing.frame.w,
              blockSize: drawing.frame.h,
            }}
          >
            <span className="ko-diagram-frame__kind">{t("architecture.flow.alt")}</span>
          </div>
        ) : null}
        {drawing.frames.map((frame) =>
          frame.first ? (
            <span
              key={`case:${frame.label}`}
              className="ko-diagram-frame__case"
              style={{
                position: "absolute",
                insetInlineStart: (drawing.frame?.x ?? 0) + 56,
                insetBlockStart: frame.y + 4,
              }}
            >
              {frame.label}
            </span>
          ) : (
            <div
              key={`case:${frame.label}`}
              className="ko-diagram-frame__split"
              style={{
                insetInlineStart: drawing.frame?.x ?? 0,
                insetBlockStart: frame.y,
                inlineSize: drawing.frame?.w ?? 0,
              }}
            >
              <span className="ko-diagram-frame__case" style={{ insetBlockStart: 4 }}>
                {frame.label}
              </span>
            </div>
          ),
        )}
        {drawing.lanes.map((lane) => {
          const entry = component(lane.id);
          return (
            <span
              key={lane.id}
              className={
                entry?.kind === "person"
                  ? "ko-diagram-lane ko-diagram-lane--person"
                  : "ko-diagram-lane"
              }
              style={{ insetInlineStart: lane.x, insetBlockStart: drawing.top }}
            >
              {entry?.title ?? lane.id}
            </span>
          );
        })}
        {drawing.messages.map((message) => (
          <DiagramTag
            key={`label:${message.number}`}
            x={((drawing.lanes[message.from]?.x ?? 0) + (drawing.lanes[message.to]?.x ?? 0)) / 2}
            y={message.y - 24}
            align="center"
          >
            {`${message.number}  ${message.label}`}
          </DiagramTag>
        ))}
      </DiagramCanvas>
      {sheetOpen ? (
        <WindowPane width={400}>
          <DiagramPanel
            code={item.item.id}
            title={item.item.title}
            view={place.yaml ? "yaml" : "sheet"}
            onView={(view) => go({ yaml: view === "yaml" }, { replace: true })}
            onClose={() => {
              setSheetOpen(false);
              if (place.yaml) go({ yaml: false }, { replace: true });
            }}
            labels={{
              panel: t("architecture.panel.flowLabel", { flow: item.item.title }),
              close: t("architecture.panel.close"),
              views: t("architecture.panel.views"),
              sheet: t("architecture.panel.sheet"),
              yaml: t("architecture.panel.yaml"),
            }}
          >
            {place.yaml ? (
              <ItemFile
                t={t}
                call={call}
                section="flows"
                id={item.item.id}
                path={`architecture/flows/${item.item.id}.yaml`}
                note={t("architecture.panel.flowFileNote")}
              />
            ) : (
              <>
                {item.item.summary ? (
                  <p className="ko-diagram-panel__lead">{item.item.summary}</p>
                ) : null}
                <DiagramPanelPart title={t("architecture.sheet.participants")}>
                  <p className="ko-diagram-panel__lead">
                    {participants.map((id) => component(id)?.title ?? id).join(", ")}
                  </p>
                </DiagramPanelPart>
                <DiagramPanelPart title={t("architecture.sheet.steps")}>
                  <ol className="ko-diagram-panel__rows">
                    {steps.map((step, index) => (
                      <li
                        key={`${step.from}>${step.to}:${step.label}`}
                        className="ko-diagram-panel__row"
                      >
                        <span className="ko-diagram-panel__type">
                          {index + 1} · {component(step.from)?.title ?? step.from} →{" "}
                          {component(step.to)?.title ?? step.to}
                        </span>
                        <span>{step.label}</span>
                        {step.branch ? (
                          <span className="ko-diagram-panel__note">{step.branch}</span>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                </DiagramPanelPart>
              </>
            )}
          </DiagramPanel>
        </WindowPane>
      ) : null}
    </div>
  );
}
