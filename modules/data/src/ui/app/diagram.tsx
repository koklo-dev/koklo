import type { DeliverableKindProps, DeliverableTranslate } from "@koklo/shell";
import { Button, EmptyState, Icon, SkeletonList } from "@koklo/ui";
import { type CSSProperties, useCallback, useEffect, useState } from "react";
import type { DataCardinality } from "../../domain/tables.ts";
import type { DataDiagram as Diagram } from "../../operations/diagram.ts";

const CARDINALITY_KEYS: Readonly<Record<DataCardinality, string>> = {
  "1-1": "data.cardinality.oneOne",
  "1-0..1": "data.cardinality.oneOptional",
  "1-n": "data.cardinality.oneMany",
  "n-1": "data.cardinality.manyOne",
  "n-n": "data.cardinality.manyMany",
};

/** `n → 1`, or `n → 1, facultatif` when the field holding it may stay empty. */
export function cardinalityText(
  t: DeliverableTranslate,
  link: { readonly cardinality: DataCardinality; readonly optional: boolean },
): string {
  const cardinality = t(CARDINALITY_KEYS[link.cardinality]);
  return link.optional ? t("data.diagram.optional", { cardinality }) : cardinality;
}

// Sober, as the sprint's rule says: neutral boxes and borders, the hierarchy in the text alone, no colour per domain.
const GRID: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
  gap: 16,
};
const BOX: CSSProperties = {
  display: "grid",
  alignContent: "start",
  gap: 10,
  padding: "16px 16px 18px",
  border: "1px solid var(--ko-border)",
  borderRadius: 18,
  background: "var(--ko-raised)",
};
const BOX_HEAD: CSSProperties = {
  display: "flex",
  alignItems: "baseline",
  justifyContent: "space-between",
  gap: 8,
  marginBlockEnd: 2,
};
const DOMAIN: CSSProperties = { margin: 0, fontSize: 17, fontWeight: 600 };
const COUNT: CSSProperties = { fontSize: 13, color: "var(--ko-muted)", whiteSpace: "nowrap" };
const TABLE_BUTTON: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
  inlineSize: "100%",
  minBlockSize: 44,
  padding: "0 12px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
  fontFamily: "var(--ko-font-mono)",
  fontSize: 14,
  cursor: "pointer",
  textAlign: "start",
};
const LINKS_TITLE: CSSProperties = {
  margin: "8px 0 0",
  paddingInline: 4,
  fontSize: 14,
  fontWeight: 600,
  color: "var(--ko-muted)",
};
const MONO: CSSProperties = { fontFamily: "var(--ko-font-mono)", fontSize: 14 };
const MUTED: CSSProperties = { fontSize: 14, color: "var(--ko-muted)" };

type Load =
  | { readonly phase: "loading" }
  | { readonly phase: "failed" }
  | { readonly phase: "ready"; readonly diagram: Diagram };

/**
 * The Diagramme section (board FinDonnees): the domains as sober boxes with their tables, then the links between the
 * tables and their cardinality. A click on a table opens its sheet in the Tables section.
 */
export function DataDiagram({ t, call, version, openItem }: DeliverableKindProps) {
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

  if (load.phase === "loading") return <SkeletonList label={t("data.diagram.loading")} />;
  if (load.phase === "failed") {
    return (
      <div role="alert" style={{ display: "grid", gap: 12, justifyItems: "start" }}>
        <p style={{ margin: 0 }}>{t("data.diagram.failed")}</p>
        <Button onClick={() => read()}>{t("data.diagram.retry")}</Button>
      </div>
    );
  }
  const { diagram } = load;
  if (diagram.tables === 0) {
    return <EmptyState title={t("data.diagram.empty")} description={t("data.diagram.emptyHint")} />;
  }
  const boxes = [
    ...diagram.domains.map((domain) => ({ ...domain, group: domain.id as string | null })),
    ...(diagram.ungrouped.length > 0
      ? [{ id: "-", title: t("data.diagram.ungrouped"), tables: diagram.ungrouped, group: null }]
      : []),
  ];
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <ul aria-label={t("data.diagram.label")} style={{ ...GRID, margin: 0, padding: 0 }}>
        {boxes.map((box) => (
          <li key={box.id} style={{ ...BOX, listStyle: "none" }}>
            <div style={BOX_HEAD}>
              <h2 style={DOMAIN}>{box.title}</h2>
              <span style={COUNT}>{t("data.diagram.count", { count: box.tables.length })}</span>
            </div>
            {box.tables.map((table) => (
              <button
                key={table.id}
                type="button"
                style={TABLE_BUTTON}
                aria-label={t("data.diagram.open", { table: table.id })}
                onClick={() => openItem("tables", box.group, table.id)}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{table.id}</span>
                <Icon name="chevron_right" size={18} />
              </button>
            ))}
          </li>
        ))}
      </ul>
      <h2 style={LINKS_TITLE}>{t("data.diagram.links")}</h2>
      {diagram.links.length === 0 ? (
        <p style={{ ...MUTED, margin: 0, paddingInline: 4 }}>{t("data.diagram.noLinks")}</p>
      ) : (
        <div className="ko-table">
          <table aria-label={t("data.diagram.links")}>
            <thead className="ko-visually-hidden">
              <tr>
                <th scope="col">{t("data.diagram.from")}</th>
                <th scope="col">{t("data.diagram.to")}</th>
                <th scope="col">{t("data.diagram.kind")}</th>
              </tr>
            </thead>
            <tbody>
              {diagram.links.map((link) => (
                <tr key={`${link.from}>${link.to}`}>
                  <td style={MONO}>{link.from}</td>
                  <td style={MONO}>
                    <span aria-hidden="true" style={{ ...MUTED, marginInlineEnd: 24 }}>
                      →
                    </span>
                    {link.to}
                  </td>
                  <td style={MUTED}>{cardinalityText(t, link)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
