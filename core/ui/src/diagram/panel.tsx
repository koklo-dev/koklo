import type { ReactNode } from "react";
import { IconButton } from "../components/icon-button.tsx";
import { Segmented } from "../components/segmented.tsx";

export interface DiagramPanelProps {
  /** The item's key above its name, in monospace (`rendez_vous`, `api`, `ADR-002`). */
  readonly code: string;
  readonly title: string;
  /** `Fiche` or `YAML`; the panel has no tabs when `onView` is left out. */
  readonly view?: "sheet" | "yaml";
  readonly onView?: (view: "sheet" | "yaml") => void;
  readonly labels: {
    /** The panel's accessible name (`Fiche de rendez_vous`). */
    readonly panel: string;
    readonly close: string;
    readonly views: string;
    readonly sheet: string;
    readonly yaml: string;
  };
  onClose(): void;
  readonly children: ReactNode;
}

/**
 * The sheet beside a drawing (boards DaDonneesTable, DaDonneesYaml, DaArchiComposant): the item's key and name, the
 * close button, `Fiche` and `YAML`, then what it holds, scrolled on its own. The window draws it in its end column.
 */
export function DiagramPanel({
  code,
  title,
  view,
  onView,
  labels,
  onClose,
  children,
}: DiagramPanelProps) {
  return (
    <section className="ko-diagram-panel" aria-label={labels.panel}>
      <header className="ko-diagram-panel__head">
        <div className="ko-diagram-panel__titles">
          <span className="ko-diagram-panel__code">{code}</span>
          <h2 className="ko-diagram-panel__title">{title}</h2>
        </div>
        <IconButton icon="close" label={labels.close} size="sm" onClick={onClose} />
      </header>
      {onView ? (
        <Segmented
          className="ko-diagram-panel__views"
          label={labels.views}
          value={view ?? "sheet"}
          onValueChange={(next) => onView(next === "yaml" ? "yaml" : "sheet")}
          options={[
            { value: "sheet", label: labels.sheet },
            { value: "yaml", label: labels.yaml },
          ]}
        />
      ) : null}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a long sheet scrolls, and the keyboard must reach it. */}
      <div className="ko-diagram-panel__body" tabIndex={0}>
        {children}
      </div>
    </section>
  );
}

/** A part of a sheet: a small muted heading, then its content (`Champs`, `Relations`, `Possède, dans les Données`). */
export function DiagramPanelPart({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="ko-diagram-panel__part" aria-label={title}>
      <h3 className="ko-diagram-panel__heading">{title}</h3>
      {children}
    </section>
  );
}

export interface DiagramFileProps {
  /** `data/tables/rendez_vous.yaml`. */
  readonly path: string;
  /** The file, or null where the host cannot say. */
  readonly content: string | null;
  readonly labels: {
    /** `Source de vérité`. */
    readonly source: string;
    /** What the file is, under it (`Un fichier par table…`). */
    readonly note?: string;
    readonly missing: string;
  };
}

/** The exact file of an item, numbered line by line (boards DaDonneesYaml, DaArchiYaml, DaArchiFluxYaml). */
export function DiagramFile({ path, content, labels }: DiagramFileProps) {
  const lines = content === null ? [] : content.replace(/\n$/, "").split("\n");
  return (
    <div className="ko-diagram-file">
      <p className="ko-diagram-file__path">
        <span>{path}</span>
        <span className="ko-diagram-file__badge">{labels.source}</span>
      </p>
      {content === null ? (
        <p className="ko-diagram-file__missing">{labels.missing}</p>
      ) : (
        <pre className="ko-diagram-file__code">
          <code>
            {lines.map((line, index) => {
              const colon = /^(\s*(?:- )?[^\s:#][^:#]*:)(\s.*|$)/.exec(line);
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a file's lines are its order.
                <span key={index} className="ko-diagram-file__line">
                  <span className="ko-diagram-file__number" aria-hidden="true">
                    {index + 1}
                  </span>
                  {colon ? (
                    <>
                      <span className="ko-diagram-file__key">{colon[1]}</span>
                      <span className="ko-diagram-file__value">{colon[2]}</span>
                    </>
                  ) : (
                    <span className="ko-diagram-file__value">{line}</span>
                  )}
                  {"\n"}
                </span>
              );
            })}
          </code>
        </pre>
      )}
      {labels.note ? <p className="ko-diagram-file__note">{labels.note}</p> : null}
    </div>
  );
}
