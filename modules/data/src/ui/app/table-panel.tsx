import type { DeliverableItemPage } from "@koklo/kit";
import type { DeliverableKindProps, DeliverableTranslate } from "@koklo/shell";
import { DiagramFile, DiagramPanel, DiagramPanelPart, SkeletonList } from "@koklo/ui";
import { useEffect, useState } from "react";
import { cardinalityEnds } from "../../domain/tables.ts";
import type { DataDiagram } from "../../operations/diagram.ts";
import type { DataTable } from "./layout.ts";

/** A relation as the sheet says it: its ends, the other table, and a sentence. */
export interface SheetRelation {
  readonly ends: string;
  readonly table: string;
  readonly sentence: string;
}

/**
 * The relations of a table, those it holds then those that cite it, each in a sentence (board DaDonneesTable): `Plusieurs
 * rendez_vous pour un clientes`, `Un acomptes pour un rendez_vous`. Pure.
 */
export function relationsOf(
  t: DeliverableTranslate,
  table: string,
  diagram: DataDiagram,
): SheetRelation[] {
  const sentence = (from: string, to: string, [a, b]: [string, string]) => {
    if (a === "n" && b === "n") return t("data.relation.manyMany", { from, to });
    if (a === "1" && b === "1") return t("data.relation.oneOne", { from, to });
    if (a === "0..1") return t("data.relation.atMostOne", { from, to });
    if (b === "0..1") return t("data.relation.optional", { from, to });
    if (a === "1" && b === "n") return t("data.relation.oneMany", { from, to });
    return t("data.relation.manyOne", { from, to });
  };
  return [
    ...diagram.links
      .filter((link) => link.from === table)
      .map((link) => {
        const ends = cardinalityEnds(link);
        return {
          ends: `${ends[0]} → ${ends[1]}`,
          table: link.to,
          sentence: sentence(table, link.to, ends),
        };
      }),
    ...diagram.links
      .filter((link) => link.to === table && link.from !== table)
      .map((link) => {
        const ends = cardinalityEnds(link);
        return {
          ends: `${ends[1]} ← ${ends[0]}`,
          table: link.from,
          sentence: sentence(link.from, table, ends),
        };
      }),
  ];
}

/**
 * The sheet of the table selected on the drawing (boards DaDonneesTable, DaDonneesYaml): what it is, its domain, its
 * fields with their notes, its relations in sentences and what it comes from; or its exact file, numbered.
 */
export function TablePanel({
  t,
  call,
  table,
  diagram,
  yaml,
  onView,
  onClose,
  onTable,
  onDomain,
}: {
  readonly t: DeliverableTranslate;
  readonly call: DeliverableKindProps["call"];
  readonly table: DataTable;
  readonly diagram: DataDiagram;
  readonly yaml: boolean;
  onView(view: "sheet" | "yaml"): void;
  onClose(): void;
  onTable(id: string): void;
  onDomain(domain: string): void;
}) {
  const domain = diagram.domains.find((item) => item.tables.some((entry) => entry.id === table.id));
  const relations = relationsOf(t, table.id, diagram);
  return (
    <DiagramPanel
      code={table.id}
      title={table.title}
      view={yaml ? "yaml" : "sheet"}
      onView={onView}
      onClose={onClose}
      labels={{
        panel: t("data.panel.label", { table: table.id }),
        close: t("data.panel.close"),
        views: t("data.panel.views"),
        sheet: t("data.panel.sheet"),
        yaml: t("data.panel.yaml"),
      }}
    >
      {yaml ? (
        <TableFile t={t} call={call} id={table.id} />
      ) : (
        <>
          {table.role ? <p className="ko-diagram-panel__lead">{table.role}</p> : null}
          <p className="ko-diagram-panel__meta">
            {t("data.sheet.domain")}{" "}
            {domain ? (
              <button
                type="button"
                className="ko-diagram-panel__link ko-diagram-panel__link--text"
                onClick={() => onDomain(domain.id)}
              >
                {domain.title} ›
              </button>
            ) : (
              t("data.diagram.ungrouped")
            )}
          </p>
          <DiagramPanelPart title={t("data.sheet.fields")}>
            <ul className="ko-diagram-panel__rows">
              {table.fields.map((field) => {
                const note = [
                  field.primary ? t("data.panel.keyNote") : "",
                  field.personal ? t("data.panel.personalNote") : "",
                  field.required || field.primary ? "" : t("data.panel.optionalNote"),
                  field.note,
                ]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <li key={field.name} className="ko-diagram-panel__row">
                    <span
                      className={
                        field.primary || field.reference
                          ? "ko-diagram-panel__name ko-diagram-panel__accent"
                          : "ko-diagram-panel__name"
                      }
                    >
                      {field.name}
                    </span>
                    {field.reference ? (
                      <button
                        type="button"
                        className="ko-diagram-panel__link"
                        onClick={() => onTable(field.reference as string)}
                      >
                        → {field.reference}
                      </button>
                    ) : (
                      <span className="ko-diagram-panel__type">
                        {t(`data.short.${field.type}`)}
                      </span>
                    )}
                    {note ? <span className="ko-diagram-panel__note">{note}</span> : null}
                  </li>
                );
              })}
            </ul>
          </DiagramPanelPart>
          {relations.length > 0 ? (
            <DiagramPanelPart title={t("data.panel.relations")}>
              {relations.map((relation) => (
                <div key={`${relation.ends}/${relation.table}`} className="ko-diagram-panel__pair">
                  <span>{relation.ends}</span>
                  <span>
                    <button
                      type="button"
                      className="ko-diagram-panel__link"
                      onClick={() => onTable(relation.table)}
                    >
                      {relation.table}
                    </button>
                    <br />
                    <span className="ko-diagram-panel__meta">{relation.sentence}</span>
                  </span>
                </div>
              ))}
            </DiagramPanelPart>
          ) : null}
          {table.sources.length > 0 ? (
            <DiagramPanelPart title={t("data.panel.sources")}>
              <p className="ko-diagram-panel__chips">
                {table.sources.map((source) => (
                  <span key={source} className="ko-diagram-panel__name ko-diagram-panel__accent">
                    {source}
                  </span>
                ))}
              </p>
            </DiagramPanelPart>
          ) : null}
        </>
      )}
    </DiagramPanel>
  );
}

/** The table's exact file, as `data.item` gives it: the one the next commit writes. */
function TableFile({
  t,
  call,
  id,
}: {
  readonly t: DeliverableTranslate;
  readonly call: DeliverableKindProps["call"];
  readonly id: string;
}) {
  const [read, setRead] = useState<
    { id: string; file: DeliverableItemPage["file"] } | "failed" | null
  >(null);
  useEffect(() => {
    let live = true;
    call<DeliverableItemPage>("item", { section: "tables", id }).then(
      (item) => live && setRead({ id, file: item.file }),
      () => live && setRead("failed"),
    );
    return () => {
      live = false;
    };
  }, [call, id]);
  if (read === null || (read !== "failed" && read.id !== id)) {
    return <SkeletonList label={t("data.panel.fileLoading")} />;
  }
  const file = read === "failed" ? null : read.file;
  return (
    <DiagramFile
      path={file?.path ?? `data/tables/${id}.yaml`}
      content={file?.content ?? null}
      labels={{
        source: t("data.panel.source"),
        note: t("data.panel.fileNote"),
        missing: t("data.panel.fileMissing"),
      }}
    />
  );
}
