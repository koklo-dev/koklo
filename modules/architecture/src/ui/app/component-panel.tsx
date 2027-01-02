import type { DeliverableItemPage } from "@koklo/kit";
import type { DeliverableKindProps, DeliverableTranslate } from "@koklo/shell";
import { DiagramFile, DiagramPanel, DiagramPanelPart, SkeletonList } from "@koklo/ui";
import { useEffect, useState } from "react";
import type { ArchitectureSchema } from "../../operations/schema.ts";
import type { SchemaComponent } from "./layout.ts";

/** Reads an item's exact file with `<module>.item` (the one the next commit writes). */
export function useItemFile(call: DeliverableKindProps["call"], section: string, id: string) {
  const [read, setRead] = useState<
    { key: string; file: DeliverableItemPage["file"] } | "failed" | null
  >(null);
  const key = `${section}/${id}`;
  useEffect(() => {
    let live = true;
    call<DeliverableItemPage>("item", { section, id }).then(
      (item) => live && setRead({ key: `${section}/${id}`, file: item.file }),
      () => live && setRead("failed"),
    );
    return () => {
      live = false;
    };
  }, [call, section, id]);
  if (read === null || (read !== "failed" && read.key !== key)) return { loading: true as const };
  return { loading: false as const, file: read === "failed" ? null : read.file };
}

/** The exact file beside a drawing, numbered, with what it is. */
export function ItemFile({
  t,
  call,
  section,
  id,
  path,
  note,
}: {
  readonly t: DeliverableTranslate;
  readonly call: DeliverableKindProps["call"];
  readonly section: string;
  readonly id: string;
  readonly path: string;
  readonly note: string;
}) {
  const read = useItemFile(call, section, id);
  if (read.loading) return <SkeletonList label={t("architecture.panel.fileLoading")} />;
  return (
    <DiagramFile
      path={read.file?.path ?? path}
      content={read.file?.content ?? null}
      labels={{
        source: t("architecture.panel.source"),
        note,
        missing: t("architecture.panel.fileMissing"),
      }}
    />
  );
}

/**
 * The sheet of the component selected on the schema (boards DaArchiComposant, DaArchiYaml): what it does, the tables
 * it owns in the Data, the features it serves, whom it calls and who calls it, the decisions that concern it; or its
 * exact file.
 */
export function ComponentPanel({
  t,
  call,
  schema,
  component,
  yaml,
  onView,
  onClose,
  onComponent,
  onDecision,
  onTable,
}: {
  readonly t: DeliverableTranslate;
  readonly call: DeliverableKindProps["call"];
  readonly schema: ArchitectureSchema;
  readonly component: SchemaComponent;
  readonly yaml: boolean;
  onView(view: "sheet" | "yaml"): void;
  onClose(): void;
  onComponent(id: string): void;
  onDecision(id: string): void;
  /** Opens the Data on a table; left out where the Data app is off. */
  readonly onTable: ((table: string) => void) | undefined;
}) {
  const titleOf = (id: string) =>
    [...schema.layers.flatMap((layer) => layer.components), ...schema.ungrouped].find(
      (item) => item.id === id,
    )?.title ?? id;
  const via = (link: ArchitectureSchema["links"][number]) =>
    [link.label, link.async ? t("architecture.panel.async") : ""].filter(Boolean).join(", ");
  const calls = schema.links.filter((link) => link.from === component.id);
  const calledBy = schema.links.filter((link) => link.to === component.id);
  const decisions = schema.decisions.filter((decision) =>
    component.decisions.includes(decision.id),
  );
  return (
    <DiagramPanel
      code={component.id}
      title={component.title}
      view={yaml ? "yaml" : "sheet"}
      onView={onView}
      onClose={onClose}
      labels={{
        panel: t("architecture.panel.label", { component: component.title }),
        close: t("architecture.panel.close"),
        views: t("architecture.panel.views"),
        sheet: t("architecture.panel.sheet"),
        yaml: t("architecture.panel.yaml"),
      }}
    >
      {yaml ? (
        <ItemFile
          t={t}
          call={call}
          section="components"
          id={component.id}
          path={`architecture/components/${component.id}.yaml`}
          note={t("architecture.panel.componentFileNote")}
        />
      ) : (
        <>
          <p className="ko-diagram-panel__meta">
            {t(`architecture.kind.${component.kind}`)}
            {component.technology ? ` · ${component.technology}` : ""}
          </p>
          {component.role ? <p className="ko-diagram-panel__lead">{component.role}</p> : null}
          {component.owns.length > 0 ? (
            <DiagramPanelPart title={t("architecture.panel.owns")}>
              <p className="ko-diagram-panel__chips">
                {component.owns.map((table) =>
                  onTable ? (
                    <button
                      key={table}
                      type="button"
                      className="ko-diagram-panel__link"
                      onClick={() => onTable(table)}
                    >
                      {table}
                    </button>
                  ) : (
                    <span key={table} className="ko-diagram-panel__name ko-diagram-panel__accent">
                      {table}
                    </span>
                  ),
                )}
              </p>
            </DiagramPanelPart>
          ) : null}
          {component.serves.length > 0 ? (
            <DiagramPanelPart title={t("architecture.panel.serves")}>
              <p className="ko-diagram-panel__chips">
                {component.serves.map((feature) => (
                  <span key={feature} className="ko-diagram-panel__name ko-diagram-panel__accent">
                    {feature}
                  </span>
                ))}
              </p>
            </DiagramPanelPart>
          ) : null}
          {calls.length > 0 ? (
            <DiagramPanelPart title={t("architecture.panel.calls")}>
              {calls.map((link) => (
                <p key={`${link.to}/${link.label}`} className="ko-diagram-panel__meta">
                  <button
                    type="button"
                    className="ko-diagram-panel__link ko-diagram-panel__link--text"
                    onClick={() => onComponent(link.to)}
                  >
                    {titleOf(link.to)}
                  </button>{" "}
                  {via(link)}
                </p>
              ))}
            </DiagramPanelPart>
          ) : null}
          {calledBy.length > 0 ? (
            <DiagramPanelPart title={t("architecture.panel.calledBy")}>
              {calledBy.map((link) => (
                <p key={`${link.from}/${link.label}`} className="ko-diagram-panel__meta">
                  <button
                    type="button"
                    className="ko-diagram-panel__link ko-diagram-panel__link--text"
                    onClick={() => onComponent(link.from)}
                  >
                    {titleOf(link.from)}
                  </button>{" "}
                  {via(link)}
                </p>
              ))}
            </DiagramPanelPart>
          ) : null}
          {decisions.length > 0 ? (
            <DiagramPanelPart title={t("architecture.panel.decisions")}>
              {decisions.map((decision) => (
                <div key={decision.id} className="ko-diagram-panel__pair">
                  <button
                    type="button"
                    className="ko-diagram-panel__link"
                    onClick={() => onDecision(decision.id)}
                  >
                    {decision.id}
                  </button>
                  <span>{decision.title}</span>
                </div>
              ))}
            </DiagramPanelPart>
          ) : null}
        </>
      )}
    </DiagramPanel>
  );
}
