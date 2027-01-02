import { type DeliverableKindProps, type DeliverableTranslate, WindowPane } from "@koklo/shell";
import {
  Button,
  DiagramCanvas,
  type DiagramLine,
  DiagramLines,
  type DiagramMiniItem,
  DiagramTag,
  EmptyState,
  Icon,
  Segmented,
  SkeletonList,
} from "@koklo/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { DataDiagram as Diagram } from "../../operations/diagram.ts";
import { type DataCard, type DataDetail, type DataTable, layoutData, NO_DOMAIN } from "./layout.ts";
import { TablePanel } from "./table-panel.tsx";

type Load =
  | { readonly phase: "loading" }
  | { readonly phase: "failed" }
  | { readonly phase: "ready"; readonly diagram: Diagram };

/** Reads `data.diagram` for the version the window reads; `retry` reads again. */
function useDiagram(call: DeliverableKindProps["call"], version: string | undefined) {
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const read = useCallback(() => {
    let live = true;
    setLoad({ phase: "loading" });
    call<Diagram>("diagram", version ? { version } : {}).then(
      (diagram) => live && setLoad({ phase: "ready", diagram }),
      () => live && setLoad({ phase: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [call, version]);
  useEffect(() => read(), [read]);
  return { load, retry: read };
}

/** A field's type on its card: `uuid · clé`, `→ clientes`, or the type's short word (`date-heure`). */
export function typeText(t: DeliverableTranslate, field: DataTable["fields"][number]): string {
  if (field.primary) return t("data.diagram.key", { type: field.type });
  if (field.reference) return `→ ${field.reference}`;
  return t(`data.short.${field.type}`);
}

/**
 * The Diagramme section, redone on boards DaDonnees, DaDonneesNoms, DaDonneesDomaine and DaDonneesZoom: the whole
 * base on one drawing, every table with its fields, each link from the field that holds it to the key it cites, with
 * its cardinality. The sidebar's domains narrow it to one domain and its neighbours; a click on a table selects it and
 * opens its sheet and its YAML beside the drawing (DaDonneesTable, DaDonneesYaml).
 */
export function DataDiagram({ t, call, version, place, go, actions }: DeliverableKindProps) {
  const { load, retry } = useDiagram(call, version);
  const [detail, setDetail] = useState<DataDetail>("fields");
  const [sheetHidden, setSheetHidden] = useState(false);
  const [goTo, setGoTo] = useState("");
  const diagram = load.phase === "ready" ? load.diagram : null;
  const drawing = useMemo(
    () =>
      diagram
        ? layoutData(diagram, {
            detail,
            domain: place.group,
            ungrouped: t("data.diagram.ungrouped"),
          })
        : null,
    [diagram, detail, place.group, t],
  );

  if (load.phase === "loading") return <SkeletonList label={t("data.diagram.loading")} />;
  if (load.phase === "failed" || !diagram || !drawing) {
    return (
      <div role="alert" style={{ display: "grid", gap: 12, justifyItems: "start" }}>
        <p style={{ margin: 0 }}>{t("data.diagram.failed")}</p>
        <Button onClick={() => retry()}>{t("data.diagram.retry")}</Button>
      </div>
    );
  }
  if (diagram.tables === 0) {
    return <EmptyState title={t("data.diagram.empty")} description={t("data.diagram.emptyHint")} />;
  }

  const selected = place.item;
  const tableOf = (id: string) =>
    [...diagram.domains.flatMap((domain) => domain.tables), ...diagram.ungrouped].find(
      (table) => table.id === id,
    );
  const domainOf = (id: string) =>
    diagram.domains.find((domain) => domain.tables.some((table) => table.id === id))?.id ??
    NO_DOMAIN;
  const selectedTable = selected ? tableOf(selected) : undefined;
  const sheetOpen = Boolean(selectedTable) && !sheetHidden;
  const focus = selected ? drawing.cards.find((card) => card.table.id === selected) : undefined;
  const linked = new Set(
    selected
      ? diagram.links.flatMap((link) =>
          link.from === selected ? [link.to] : link.to === selected ? [link.from] : [],
        )
      : [],
  );
  /** Selects a table: in the domain shown when it is in it, else on the whole base. */
  const select = (id: string) => {
    setSheetHidden(false);
    const stays = !place.group || domainOf(id) === place.group;
    go({ item: id, ...(stays ? {} : { group: null }) });
  };
  const lines: DiagramLine[] = drawing.wires.map((wire) => ({
    id: wire.id,
    points: wire.points,
    hot: Boolean(selected) && (wire.from === selected || wire.to === selected),
    dashed: wire.many !== null,
  }));
  const minimap: DiagramMiniItem[] = [
    ...drawing.zones.map((zone) => ({
      id: `zone:${zone.id}`,
      tone: "zone" as const,
      ...box(zone),
    })),
    ...drawing.cards.map((card) => ({
      id: card.table.id,
      tone: card.table.id === selected ? ("current" as const) : ("node" as const),
      ...box(card),
    })),
  ];
  const focused = place.group ? drawing.zones[0] : undefined;
  const summary = focused
    ? t("data.diagram.domainSummary", { tables: focused.count, links: drawing.wires.length })
    : t("data.diagram.summary", {
        tables: diagram.tables,
        domains: diagram.domains.filter((domain) => domain.tables.length > 0).length,
        links: diagram.links.length,
      });
  const tables = [...diagram.domains.flatMap((domain) => domain.tables), ...diagram.ungrouped];

  return (
    <div className="ko-deliverable-canvas">
      <DiagramCanvas
        width={drawing.width}
        height={drawing.height}
        resetKey={`${place.group ?? ""}/${detail}`}
        focus={focus ? box(focus) : null}
        minimap={minimap}
        labels={{
          canvas: focused
            ? t("data.diagram.canvasDomain", { domain: focused.title })
            : t("data.diagram.canvas"),
          zoomIn: t("data.diagram.zoomIn"),
          zoomOut: t("data.diagram.zoomOut"),
          fit: t("data.diagram.fit"),
          zoom: (percent) => t("data.diagram.zoom", { percent }),
          minimap: t("data.diagram.minimap"),
        }}
        summary={summary}
        tools={
          <>
            {actions}
            <Segmented
              label={t("data.diagram.detail")}
              value={detail}
              onValueChange={(value) => setDetail(value === "names" ? "names" : "fields")}
              options={[
                { value: "fields", label: t("data.diagram.fields") },
                { value: "names", label: t("data.diagram.names") },
              ]}
            />
            <label className="ko-diagram-goto">
              <Icon name="search" size={18} />
              <input
                className="ko-diagram-goto__input"
                list="ko-diagram-goto-tables"
                value={goTo}
                placeholder={t("data.diagram.goTo")}
                aria-label={t("data.diagram.goTo")}
                onChange={(event) => {
                  const value = event.target.value.trim();
                  setGoTo(event.target.value);
                  if (tableOf(value)) {
                    select(value);
                    setGoTo("");
                  }
                }}
              />
              <datalist id="ko-diagram-goto-tables">
                {tables.map((table) => (
                  <option key={table.id} value={table.id}>
                    {table.title}
                  </option>
                ))}
              </datalist>
            </label>
            <Button
              size="sm"
              icon="contact_page"
              variant={sheetOpen ? "primary" : "secondary"}
              aria-pressed={sheetOpen}
              disabled={!selectedTable}
              onClick={() => setSheetHidden(sheetOpen)}
            >
              {t("data.diagram.sheet")}
            </Button>
          </>
        }
        legend={<Legend t={t} />}
      >
        <DiagramLines width={drawing.width} height={drawing.height} lines={lines} />
        {drawing.zones.map((zone) => (
          <div
            key={zone.id}
            className="ko-diagram-zone"
            style={{
              insetInlineStart: zone.x,
              insetBlockStart: zone.y,
              inlineSize: zone.w,
              blockSize: zone.h,
            }}
          >
            {zone.id === NO_DOMAIN ? (
              <span className="ko-diagram-zone__head" style={{ cursor: "default" }}>
                <span className="ko-diagram-zone__name">{zone.title}</span>
                <span className="ko-diagram-zone__count">
                  {t("data.diagram.count", { count: zone.count })}
                </span>
              </span>
            ) : (
              <button
                type="button"
                className="ko-diagram-zone__head"
                title={t("data.diagram.openDomain", { domain: zone.title })}
                onClick={() =>
                  go({
                    group: zone.id,
                    item: selected && domainOf(selected) === zone.id ? selected : null,
                  })
                }
              >
                <span className="ko-diagram-zone__name">{zone.title}</span>{" "}
                <span className="ko-diagram-zone__count">
                  {t("data.diagram.count", { count: zone.count })}
                </span>
              </button>
            )}
          </div>
        ))}
        {drawing.wires.flatMap((wire) => {
          const hot = Boolean(selected) && (wire.from === selected || wire.to === selected);
          return [
            ...wire.ends.map((end, index) => (
              <DiagramTag
                // biome-ignore lint/suspicious/noArrayIndexKey: a wire has two ends, always in this order.
                key={`${wire.id}/${index}`}
                x={end.x}
                y={end.y}
                align={end.align}
                mono
                hot={hot}
              >
                {end.text}
              </DiagramTag>
            )),
            ...(wire.many
              ? [
                  <DiagramTag
                    key={`${wire.id}/many`}
                    x={wire.many[0]}
                    y={wire.many[1] + 6}
                    align="center"
                    mono
                    hot={hot}
                  >
                    {t("data.legend.manyManyMark")}
                  </DiagramTag>,
                ]
              : []),
          ];
        })}
        {drawing.cards.map((card) => (
          <TableCard
            key={card.table.id}
            card={card}
            t={t}
            detail={detail}
            selected={card.table.id === selected}
            linked={linked.has(card.table.id)}
            domainTitle={
              drawing.zones.find((zone) => zone.id === card.domain)?.title ??
              domainTitle(diagram, card.domain)
            }
            onOpen={() =>
              card.neighbour
                ? go({ group: card.domain, item: card.table.id })
                : select(card.table.id)
            }
          />
        ))}
      </DiagramCanvas>
      {selectedTable && sheetOpen ? (
        <WindowPane width={400}>
          <TablePanel
            t={t}
            call={call}
            table={selectedTable}
            diagram={diagram}
            yaml={place.yaml}
            onView={(view) => go({ yaml: view === "yaml" }, { replace: true })}
            onClose={() => go({ item: null })}
            onTable={select}
            onDomain={(domain) => go({ group: domain })}
          />
        </WindowPane>
      ) : null}
    </div>
  );
}

const box = (item: { x: number; y: number; w: number; h: number }) => ({
  x: item.x,
  y: item.y,
  w: item.w,
  h: item.h,
});

const domainTitle = (diagram: Diagram, id: string) =>
  diagram.domains.find((domain) => domain.id === id)?.title ?? id;

/** What the drawing's marks mean, under it. */
function Legend({ t }: { readonly t: DeliverableTranslate }) {
  return (
    <>
      <span className="ko-diagram__legend-item">
        <span className="ko-diagram__legend-mono">{t("data.legend.keyMark")}</span>{" "}
        {t("data.legend.key")}
      </span>
      <span className="ko-diagram__legend-item">
        <span className="ko-diagram__legend-mono">{t("data.legend.referenceMark")}</span>{" "}
        {t("data.legend.reference")}
      </span>
      <span className="ko-diagram__legend-item">
        <span className="ko-diagram__legend-dot" /> {t("data.legend.personal")}
      </span>
      <span className="ko-diagram__legend-item">
        <span className="ko-diagram__legend-mono">{t("data.legend.manyMark")}</span>{" "}
        {t("data.legend.many")}
      </span>
      <span className="ko-diagram__legend-item">
        <span className="ko-diagram__legend-mono">- - -</span> {t("data.legend.manyMany")}
      </span>
    </>
  );
}

/** A table on the drawing: its name and its fields, or its name alone, or a dashed neighbour of another domain. */
function TableCard({
  card,
  t,
  detail,
  selected,
  linked,
  domainTitle,
  onOpen,
}: {
  readonly card: DataCard;
  readonly t: DeliverableTranslate;
  readonly detail: DataDetail;
  readonly selected: boolean;
  readonly linked: boolean;
  readonly domainTitle: string;
  onOpen(): void;
}) {
  const { table } = card;
  const classes = [
    "ko-diagram-card",
    card.neighbour ? "ko-diagram-card--neighbour" : "",
    detail === "names" && !card.neighbour ? "ko-diagram-card--names" : "",
    selected ? "ko-diagram-card--selected" : "",
    linked ? "ko-diagram-card--linked" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    // The card is drawn whole; its head is the button, stretched over the card, so a click anywhere opens it and its
    // name is what the card shows first (the table and its count of fields).
    <div
      data-diagram-node
      className={classes}
      style={{
        insetInlineStart: card.x,
        insetBlockStart: card.y,
        inlineSize: card.w,
        blockSize: card.h,
      }}
    >
      <button
        type="button"
        className="ko-diagram-card__head"
        aria-pressed={card.neighbour ? undefined : selected}
        title={
          card.neighbour
            ? t("data.diagram.openNeighbour", { domain: domainTitle, table: table.id })
            : undefined
        }
        onClick={onOpen}
      >
        <span className="ko-diagram-card__name">{table.id}</span>{" "}
        <span className="ko-diagram-card__sub">
          {card.neighbour
            ? `${domainTitle} ›`
            : t("data.cell.fields", { count: table.fields.length })}
        </span>
      </button>
      {card.neighbour || detail === "names"
        ? null
        : table.fields.map((field) => (
            <span
              key={field.name}
              className={[
                "ko-diagram-card__row",
                field.primary || field.reference ? "ko-diagram-card__row--accent" : "",
                field.primary ? "ko-diagram-card__row--key" : "",
                field.required ? "" : "ko-diagram-card__row--optional",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span className="ko-diagram-card__field">{field.name}</span>
              {field.personal ? (
                <span className="ko-diagram-card__personal" title={t("data.legend.personal")} />
              ) : null}
              <span
                className={
                  field.reference
                    ? "ko-diagram-card__type ko-diagram-card__type--ref"
                    : "ko-diagram-card__type"
                }
              >
                {typeText(t, field)}
              </span>
            </span>
          ))}
    </div>
  );
}
