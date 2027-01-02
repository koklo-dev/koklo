import type { DeliverableItemPageProps, DeliverableTranslate } from "@koklo/shell";
import { DiagramFile, Segmented } from "@koklo/ui";
import { alternativesOf, stringsOf } from "../../domain/architecture.ts";
import { useItemFile } from "./component-panel.tsx";
import { componentsOf, useSchema } from "./schema.tsx";

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** A part of the decision: its heading, then its paragraphs; a line that starts with `+` or `-` is a point. */
function Part({ title, body }: { readonly title: string; readonly body: string }) {
  if (!body) return null;
  const lines = body.split("\n").filter((line) => line.trim() !== "");
  return (
    <section className="ko-decision__part" aria-label={title}>
      <h2 className="ko-decision__heading">{title}</h2>
      {lines.map((line) => {
        const trimmed = line.trim();
        const mark = /^([-+−•])\s+(.*)$/.exec(trimmed);
        if (!mark) {
          return (
            <p key={line} className="ko-decision__text">
              {trimmed}
            </p>
          );
        }
        return (
          <p
            key={line}
            className={`ko-decision__point ko-decision__point--${mark[1] === "+" ? "plus" : "minus"}`}
          >
            <span aria-hidden="true">{mark[1] === "+" ? "+" : "–"}</span>
            {mark[2]}
          </p>
        );
      })}
    </section>
  );
}

/** The decision's status and the words it is said in (`Acceptée`). */
const statusOf = (t: DeliverableTranslate, status: unknown) =>
  t(
    `architecture.status.${status === "accepted" || status === "superseded" ? status : "proposed"}`,
  );

/**
 * A decision's page, redone on board DaArchiDecision: its number, status and file, its title, the context, the
 * decision, its consequences (gains `+`, costs `–`) and the options set aside with why; beside it, the decision in plain
 * words for the client and the components it concerns. `Fichier` shows the exact Markdown file.
 */
export function DecisionPage({
  item,
  t,
  call,
  place,
  go,
  openItem,
  actions,
}: DeliverableItemPageProps) {
  const { load } = useSchema(call);
  const file = useItemFile(call, "decisions", item.item.id);
  const data = item.data;
  const alternatives = alternativesOf(data);
  const concerned = stringsOf(data.components);
  const schema = load.phase === "ready" ? load.schema : null;
  const titleOf = (id: string) =>
    (schema ? componentsOf(schema).find((entry) => entry.id === id)?.title : undefined) ?? id;
  const path = `architecture/adr/${item.item.id}.md`;
  return (
    <div className="ko-decision">
      <div className="ko-decision__bar">
        <span className="ko-decision__code">{item.item.id}</span>
        <span className="ko-decision__status">{statusOf(t, data.status)}</span>
        <span className="ko-decision__path">{file.loading ? path : (file.file?.path ?? path)}</span>
        <Segmented
          label={t("architecture.panel.views")}
          options={[
            { value: "sheet", label: t("architecture.decision.page") },
            { value: "yaml", label: t("architecture.decision.file") },
          ]}
          value={place.yaml ? "yaml" : "sheet"}
          onValueChange={(next) => go({ yaml: next === "yaml" }, { replace: true })}
        />
        {actions}
      </div>
      <h1 className="ko-decision__title">{item.item.title}</h1>
      {place.yaml ? (
        <DiagramFile
          path={file.loading ? path : (file.file?.path ?? path)}
          content={file.loading ? null : (file.file?.content ?? null)}
          labels={{
            source: t("architecture.panel.source"),
            note: t("architecture.panel.decisionFileNote"),
            missing: file.loading
              ? t("architecture.panel.fileLoading")
              : t("architecture.panel.fileMissing"),
          }}
        />
      ) : (
        <div className="ko-decision__columns">
          <div className="ko-decision__main">
            <Part title={t("architecture.sheet.context")} body={text(data.context)} />
            <Part title={t("architecture.sheet.decision")} body={text(data.decision)} />
            <Part title={t("architecture.sheet.consequences")} body={text(data.consequences)} />
            {alternatives.length > 0 ? (
              <section
                className="ko-decision__part"
                aria-label={t("architecture.decision.alternatives")}
              >
                <h2 className="ko-decision__heading">{t("architecture.decision.alternatives")}</h2>
                <div className="ko-table">
                  <table aria-label={t("architecture.decision.alternatives")}>
                    <thead className="ko-visually-hidden">
                      <tr>
                        <th scope="col">{t("architecture.decision.option")}</th>
                        <th scope="col">{t("architecture.decision.reason")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {alternatives.map((alternative) => (
                        <tr key={alternative.option}>
                          <td style={{ fontWeight: 600, inlineSize: "34%" }}>
                            {alternative.option}
                          </td>
                          <td style={{ color: "var(--ko-muted)" }}>{alternative.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}
          </div>
          <aside className="ko-decision__aside">
            {text(data.plain) ? (
              <section className="ko-decision__plain" aria-label={t("architecture.decision.plain")}>
                <h2 className="ko-decision__small">{t("architecture.decision.plain")}</h2>
                <p className="ko-decision__text">{text(data.plain)}</p>
              </section>
            ) : null}
            {concerned.length > 0 ? (
              <section aria-label={t("architecture.decision.components")}>
                <h2 className="ko-decision__small">{t("architecture.decision.components")}</h2>
                <p className="ko-diagram-panel__chips">
                  {concerned.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className="ko-diagram-panel__link ko-diagram-panel__link--text"
                      onClick={() => openItem("schema", null, id)}
                    >
                      {titleOf(id)}
                    </button>
                  ))}
                </p>
              </section>
            ) : null}
          </aside>
        </div>
      )}
    </div>
  );
}
