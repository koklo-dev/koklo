import { type DeliverableKindProps, type DeliverableTranslate, WindowPane } from "@koklo/shell";
import {
  Button,
  DeliverableNotices,
  DiagramCanvas,
  DiagramLines,
  type DiagramMiniItem,
  DiagramTag,
  EmptyState,
  Icon,
  SkeletonList,
} from "@koklo/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ArchitectureSchema } from "../../operations/schema.ts";
import { ComponentPanel } from "./component-panel.tsx";
import { layoutSchema, type SchemaNode } from "./layout.ts";

/** A short arrow, solid for a synchronous link, dotted for an asynchronous one; its meaning is written next to it. */
export function Arrow({ async }: { readonly async: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: "inline-flex",
        alignItems: "center",
        inlineSize: 40,
        marginInline: 8,
        color: "var(--ko-muted)",
      }}
    >
      <span
        style={{
          flex: 1,
          borderBlockStart: `2px ${async ? "dotted" : "solid"} var(--ko-border-strong)`,
        }}
      />
      <Icon name="chevron_right" size={16} />
    </span>
  );
}

/** What the schema's checks found, in the reader's words (empty when nothing). */
export function schemaNotices(t: DeliverableTranslate, schema: ArchitectureSchema): string[] {
  const { noLayer, unknownLinks, unknownSteps } = schema.issues;
  return [
    ...(noLayer.length > 0
      ? [t("architecture.check.noLayer", { components: noLayer.join(", ") })]
      : []),
    ...unknownLinks.map((link) => t("architecture.check.unknownLink", link)),
    ...unknownSteps.map((step) => t("architecture.check.unknownStep", step)),
  ];
}

type Load =
  | { readonly phase: "loading" }
  | { readonly phase: "failed" }
  | { readonly phase: "ready"; readonly schema: ArchitectureSchema };

/** Reads `architecture.schema` for the version the window reads; `retry` reads again. */
export function useSchema(
  call: DeliverableKindProps["call"],
  version?: string,
): { load: Load; retry: () => void } {
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const read = useCallback(() => {
    let live = true;
    setLoad({ phase: "loading" });
    call<ArchitectureSchema>("schema", version ? { version } : {}).then(
      (schema) => live && setLoad({ phase: "ready", schema }),
      () => live && setLoad({ phase: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [call, version]);
  useEffect(() => read(), [read]);
  return { load, retry: read };
}

/** Every component of the schema, the bands' then those in no layer. */
export const componentsOf = (schema: ArchitectureSchema) => [
  ...schema.layers.flatMap((layer) => layer.components),
  ...schema.ungrouped,
];

/**
 * The Schéma section, redone on boards DaArchi, DaArchiComposant and DaArchiYaml: the layers as bands top to bottom,
 * each component a box in its band (a person rounded, something outside dashed), the links between them with what
 * passes, asynchronous ones dashed. A click on a component selects it and opens its sheet and its YAML beside the
 * schema.
 */
export function ArchitectureSchemaView({
  t,
  call,
  version,
  place,
  go,
  openItem,
  openApp,
  hasApp,
  actions,
}: DeliverableKindProps) {
  const { load, retry } = useSchema(call, version);
  const [sheetHidden, setSheetHidden] = useState(false);
  const [goTo, setGoTo] = useState("");
  const schema = load.phase === "ready" ? load.schema : null;
  const drawing = useMemo(
    () => (schema ? layoutSchema(schema, { noLayer: t("architecture.schema.noLayer") }) : null),
    [schema, t],
  );

  if (load.phase === "loading") return <SkeletonList label={t("architecture.schema.loading")} />;
  if (load.phase === "failed" || !schema || !drawing) {
    return (
      <div role="alert" style={{ display: "grid", gap: 12, justifyItems: "start" }}>
        <p style={{ margin: 0 }}>{t("architecture.schema.failed")}</p>
        <Button onClick={() => retry()}>{t("architecture.schema.retry")}</Button>
      </div>
    );
  }
  if (schema.components === 0) {
    return (
      <EmptyState
        title={t("architecture.schema.empty")}
        description={t("architecture.schema.emptyHint")}
      />
    );
  }
  const components = componentsOf(schema);
  const selected = place.item;
  const selectedComponent = components.find((component) => component.id === selected);
  const sheetOpen = Boolean(selectedComponent) && !sheetHidden;
  const focus = drawing.nodes.find((node) => node.component.id === selected);
  const select = (id: string) => {
    setSheetHidden(false);
    go({ item: id });
  };
  const people = components.filter((component) => component.kind === "person").length;
  const minimap: DiagramMiniItem[] = drawing.nodes.map((node) => ({
    id: node.component.id,
    tone: node.component.id === selected ? "current" : "node",
    x: node.x,
    y: node.y,
    w: node.w,
    h: node.h,
  }));
  const notices = schemaNotices(t, schema);

  return (
    <div className="ko-deliverable-canvas">
      {notices.length > 0 ? (
        <DeliverableNotices label={t("architecture.check.title")} notices={notices} />
      ) : null}
      <DiagramCanvas
        width={drawing.width}
        height={drawing.height}
        focus={focus ? { x: focus.x, y: focus.y, w: focus.w, h: focus.h } : null}
        minimap={minimap}
        labels={{
          canvas: t("architecture.schema.label"),
          zoomIn: t("architecture.diagram.zoomIn"),
          zoomOut: t("architecture.diagram.zoomOut"),
          fit: t("architecture.diagram.fit"),
          zoom: (percent) => t("architecture.diagram.zoom", { percent }),
          minimap: t("architecture.diagram.minimap"),
        }}
        summary={t("architecture.schema.summary", {
          components: components.length - people,
          people,
          links: schema.links.length,
        })}
        tools={
          <>
            {actions}
            <label className="ko-diagram-goto">
              <Icon name="search" size={18} />
              <input
                className="ko-diagram-goto__input"
                list="ko-architecture-goto"
                value={goTo}
                placeholder={t("architecture.schema.goTo")}
                aria-label={t("architecture.schema.goTo")}
                onChange={(event) => {
                  const value = event.target.value.trim();
                  setGoTo(event.target.value);
                  const found = components.find(
                    (component) => component.id === value || component.title === value,
                  );
                  if (found) {
                    select(found.id);
                    setGoTo("");
                  }
                }}
              />
              <datalist id="ko-architecture-goto">
                {components.map((component) => (
                  <option key={component.id} value={component.title} />
                ))}
              </datalist>
            </label>
            <Button
              size="sm"
              icon="contact_page"
              variant={sheetOpen ? "primary" : "secondary"}
              aria-pressed={sheetOpen}
              disabled={!selectedComponent}
              onClick={() => setSheetHidden(sheetOpen)}
            >
              {t("architecture.schema.sheet")}
            </Button>
          </>
        }
        legend={
          <>
            <span className="ko-diagram__legend-item">{t("architecture.legend.sync")}</span>
            <span className="ko-diagram__legend-item">{t("architecture.legend.async")}</span>
            <span className="ko-diagram__legend-item">{t("architecture.legend.external")}</span>
            <span className="ko-diagram__legend-item">{t("architecture.legend.open")}</span>
          </>
        }
      >
        {drawing.bands.map((band, index) => (
          <div
            key={band.id}
            className={[
              "ko-diagram-band",
              index % 2 === 1 ? "ko-diagram-band--shaded" : "",
              index > 0 ? "ko-diagram-band--ruled" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{ insetBlockStart: band.y, inlineSize: drawing.width, blockSize: band.h }}
          >
            <span className="ko-diagram-band__name">{band.title}</span>
          </div>
        ))}
        <DiagramLines
          width={drawing.width}
          height={drawing.height}
          lines={drawing.wires.map((wire) => ({
            id: wire.id,
            points: wire.points,
            hot: Boolean(selected) && (wire.from === selected || wire.to === selected),
            dashed: wire.async,
            arrow: true,
          }))}
        />
        {drawing.wires
          .filter((wire) => wire.label)
          .map((wire) => (
            <DiagramTag
              key={`${wire.id}/tag`}
              x={wire.tag.x}
              y={wire.tag.y}
              align={wire.tag.align}
              hot={Boolean(selected) && (wire.from === selected || wire.to === selected)}
            >
              {wire.label}
            </DiagramTag>
          ))}
        {drawing.nodes.map((node) => (
          <ComponentNode
            key={node.component.id}
            node={node}
            t={t}
            selected={node.component.id === selected}
            onOpen={() => select(node.component.id)}
          />
        ))}
      </DiagramCanvas>
      {selectedComponent && sheetOpen ? (
        <WindowPane width={400}>
          <ComponentPanel
            t={t}
            call={call}
            schema={schema}
            component={selectedComponent}
            yaml={place.yaml}
            onView={(view) => go({ yaml: view === "yaml" }, { replace: true })}
            onClose={() => go({ item: null })}
            onComponent={select}
            onDecision={(id) => openItem("decisions", null, id)}
            onTable={
              hasApp("data")
                ? (table) => openApp("data", `/diagram/-/${encodeURIComponent(table)}`)
                : undefined
            }
          />
        </WindowPane>
      ) : null}
    </div>
  );
}

/** A component on the schema: its name, and what it is (a person says only its name). */
function ComponentNode({
  node,
  t,
  selected,
  onOpen,
}: {
  readonly node: SchemaNode;
  readonly t: DeliverableTranslate;
  readonly selected: boolean;
  onOpen(): void;
}) {
  const { component } = node;
  const person = component.kind === "person";
  const kind = t(`architecture.kind.${component.kind}`);
  return (
    <button
      type="button"
      data-diagram-node
      className={[
        "ko-diagram-node",
        `ko-diagram-node--${component.kind}`,
        selected ? "ko-diagram-node--selected" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        insetInlineStart: node.x,
        insetBlockStart: node.y,
        inlineSize: node.w,
        blockSize: node.h,
      }}
      aria-pressed={selected}
      onClick={onOpen}
    >
      <span className="ko-diagram-node__name">{component.title}</span>
      {person ? null : (
        <>
          <span className="ko-visually-hidden">, </span>
          <span className="ko-diagram-node__kind">{kind}</span>
        </>
      )}
    </button>
  );
}
