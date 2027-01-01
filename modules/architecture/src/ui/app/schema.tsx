import type { DeliverableKindProps, DeliverableTranslate } from "@koklo/shell";
import { Button, DeliverableNotices, EmptyState, Icon, SkeletonList } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useState } from "react";
import type { ArchitectureSchema } from "../../operations/schema.ts";

// Sober, as the sprint's rule says: neutral bands and boxes, the hierarchy in the text alone (the layer's name in the
// violet accent), never a colour per layer.
const BAND: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(140px, 200px) 1fr",
  gap: 16,
  alignItems: "start",
  padding: "14px 16px",
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
  background: "var(--ko-raised)",
  listStyle: "none",
};
const LAYER: CSSProperties = {
  margin: 0,
  fontSize: 15,
  fontWeight: 600,
  color: "var(--ko-koklo-text)",
};
const LAYER_LEAD: CSSProperties = { margin: "2px 0 0", fontSize: 13, color: "var(--ko-muted)" };
const BOXES: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
  gap: 10,
  margin: 0,
  padding: 0,
};
const BOX: CSSProperties = {
  display: "grid",
  gap: 2,
  inlineSize: "100%",
  minBlockSize: 56,
  padding: "8px 12px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  textAlign: "start",
  cursor: "pointer",
};
const BOX_TITLE: CSSProperties = { fontSize: 14, fontWeight: 600 };
const BOX_TECH: CSSProperties = {
  fontFamily: "var(--ko-font-mono)",
  fontSize: 12,
  color: "var(--ko-muted)",
};
const EMPTY_LAYER: CSSProperties = { margin: 0, fontSize: 14, color: "var(--ko-muted)" };
const LINKS_TITLE: CSSProperties = {
  margin: "8px 0 0",
  paddingInline: 4,
  fontSize: 14,
  fontWeight: 600,
  color: "var(--ko-muted)",
};
const MONO: CSSProperties = { fontFamily: "var(--ko-font-mono)", fontSize: 14 };
const MUTED: CSSProperties = { fontSize: 14, color: "var(--ko-muted)" };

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

/**
 * The Schéma section (KO-1310): the layers top to bottom as sober bands (Utilisateurs, Applications, Services, Données
 * et externes), each component a neutral box that opens its page, then the links between the components with what
 * passes, asynchronous ones dotted, and what the checks found.
 */
export function ArchitectureSchemaView({ t, call, version, openItem }: DeliverableKindProps) {
  const { load, retry } = useSchema(call, version);

  if (load.phase === "loading") return <SkeletonList label={t("architecture.schema.loading")} />;
  if (load.phase === "failed") {
    return (
      <div role="alert" style={{ display: "grid", gap: 12, justifyItems: "start" }}>
        <p style={{ margin: 0 }}>{t("architecture.schema.failed")}</p>
        <Button onClick={() => retry()}>{t("architecture.schema.retry")}</Button>
      </div>
    );
  }
  const { schema } = load;
  if (schema.components === 0) {
    return (
      <EmptyState
        title={t("architecture.schema.empty")}
        description={t("architecture.schema.emptyHint")}
      />
    );
  }
  const bands: Band[] = [
    ...schema.layers.map((layer) => ({ ...layer, group: layer.id as string | null })),
    ...(schema.ungrouped.length > 0
      ? [
          {
            id: "-",
            title: t("architecture.schema.noLayer"),
            description: "",
            components: schema.ungrouped,
            group: null,
          },
        ]
      : []),
  ];
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <DeliverableNotices
        label={t("architecture.check.title")}
        notices={schemaNotices(t, schema)}
      />
      <SchemaBands bands={bands} t={t} openItem={openItem} />
      <SchemaLinks schema={schema} t={t} />
    </div>
  );
}

type Band = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly components: ArchitectureSchema["ungrouped"];
  readonly group: string | null;
};

/** The layers as bands, top to bottom, each component a neutral box that opens its page. */
function SchemaBands({
  bands,
  t,
  openItem,
}: {
  readonly bands: readonly Band[];
  readonly t: DeliverableTranslate;
  readonly openItem: DeliverableKindProps["openItem"];
}) {
  return (
    <ol
      aria-label={t("architecture.schema.label")}
      style={{ display: "grid", gap: 12, margin: 0, padding: 0 }}
    >
      {bands.map((band) => (
        <li key={band.id} style={BAND}>
          <div>
            <h2 style={LAYER}>{band.title}</h2>
            {band.description ? <p style={LAYER_LEAD}>{band.description}</p> : null}
          </div>
          {band.components.length === 0 ? (
            <p style={EMPTY_LAYER}>{t("architecture.schema.emptyLayer")}</p>
          ) : (
            <ul style={BOXES}>
              {band.components.map((component) => (
                <li key={component.id} style={{ listStyle: "none" }}>
                  <button
                    type="button"
                    style={BOX}
                    aria-label={t("architecture.schema.open", { component: component.title })}
                    onClick={() => openItem("components", band.group, component.id)}
                  >
                    <span style={BOX_TITLE}>{component.title}</span>
                    {component.technology ? (
                      <span style={BOX_TECH}>{component.technology}</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

/** The links between the components, with what passes; an asynchronous one dotted and said. */
function SchemaLinks({
  schema,
  t,
}: {
  readonly schema: ArchitectureSchema;
  readonly t: DeliverableTranslate;
}) {
  const titleOf = (id: string) =>
    [...schema.layers.flatMap((layer) => layer.components), ...schema.ungrouped].find(
      (component) => component.id === id,
    )?.title ?? id;
  return (
    <>
      <h2 style={LINKS_TITLE}>{t("architecture.schema.links")}</h2>
      {schema.links.length === 0 ? (
        <p style={{ ...MUTED, margin: 0, paddingInline: 4 }}>{t("architecture.schema.noLinks")}</p>
      ) : (
        <div className="ko-table">
          <table aria-label={t("architecture.schema.links")}>
            <thead className="ko-visually-hidden">
              <tr>
                <th scope="col">{t("architecture.column.from")}</th>
                <th scope="col">{t("architecture.column.to")}</th>
                <th scope="col">{t("architecture.column.label")}</th>
                <th scope="col">{t("architecture.column.mode")}</th>
              </tr>
            </thead>
            <tbody>
              {schema.links.map((link) => (
                <tr key={`${link.from}>${link.to}>${link.label}`}>
                  <td>{titleOf(link.from)}</td>
                  <td>
                    <Arrow async={link.async} />
                    <span style={link.known ? undefined : MONO}>{titleOf(link.to)}</span>
                  </td>
                  <td style={MUTED}>{link.label}</td>
                  <td style={MUTED}>
                    {t(link.async ? "architecture.mode.async" : "architecture.mode.sync")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
