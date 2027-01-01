import type { DeliverableGroups, DeliverableItemPage } from "@koklo/kit";
import {
  type DeliverableTranslate,
  useModuleHost,
  WindowBreadcrumb,
  WindowSidebarSection,
} from "@koklo/shell";
import { Button, DeliverableHeader, IconButton, SkeletonList } from "@koklo/ui";
import { type CSSProperties, type FormEvent, useEffect, useState } from "react";
import {
  DATA_CARDINALITIES,
  DATA_FIELD_TYPES,
  type DataCardinality,
  type DataFieldType,
} from "../../domain/tables.ts";
import type { DataDiagram } from "../../operations/diagram.ts";
import { dataView } from "./view.ts";

/** A field as the form holds it while it is typed. */
export interface FieldDraft {
  name: string;
  type: DataFieldType;
  required: boolean;
  note: string;
  reference: string;
  personal: boolean;
  /** Kept as it was: the form does not edit them. */
  primary?: true;
  values?: string[];
  max?: number;
}

export interface TableDraft {
  title: string;
  role: string;
  group: string;
  fields: FieldDraft[];
  relations: { target: string; cardinality: DataCardinality }[];
}

const EMPTY: TableDraft = { title: "", role: "", group: "", fields: [], relations: [] };

/** The draft of a stored table (`data.item`'s data). */
export function draftOf(data: Readonly<Record<string, unknown>>): TableDraft {
  const fields = Array.isArray(data.fields) ? (data.fields as Record<string, unknown>[]) : [];
  const relations = Array.isArray(data.relations)
    ? (data.relations as { target: string; cardinality: DataCardinality }[])
    : [];
  return {
    title: typeof data.title === "string" ? data.title : "",
    role: typeof data.role === "string" ? data.role : "",
    group: typeof data.group === "string" ? data.group : "",
    fields: fields.map((field) => ({
      name: String(field.name ?? ""),
      type: (field.type as DataFieldType) ?? "text",
      required: field.required === true,
      note: typeof field.note === "string" ? field.note : "",
      reference: typeof field.reference === "string" ? field.reference : "",
      personal: field.personal === true,
      ...(field.primary === true ? { primary: true as const } : {}),
      ...(Array.isArray(field.values) ? { values: field.values as string[] } : {}),
      ...(typeof field.max === "number" ? { max: field.max } : {}),
    })),
    relations: relations.map((relation) => ({ ...relation })),
  };
}

/** What `data.createItem` and `data.updateItem` receive of a draft: a reference makes its field a uuid. */
export function dataOf(draft: TableDraft): Record<string, unknown> {
  return {
    title: draft.title,
    role: draft.role,
    fields: draft.fields.map((field) => ({
      name: field.name.trim(),
      type: field.reference ? "uuid" : field.type,
      required: field.required,
      personal: field.personal,
      ...(field.note.trim() ? { note: field.note.trim() } : {}),
      ...(field.reference ? { reference: field.reference } : {}),
      ...(field.primary ? { primary: true } : {}),
      ...(field.values ? { values: field.values } : {}),
      ...(field.max === undefined ? {} : { max: field.max }),
    })),
    relations: draft.relations,
  };
}

const INPUT: CSSProperties = {
  boxSizing: "border-box",
  inlineSize: "100%",
  minBlockSize: 40,
  padding: "8px 12px",
  border: "1px solid var(--ko-border-strong)",
  borderRadius: 12,
  background: "var(--ko-raised)",
  color: "var(--ko-text)",
  font: "inherit",
};
const MONO_INPUT: CSSProperties = { ...INPUT, fontFamily: "var(--ko-font-mono)", fontSize: 14 };
const LABEL: CSSProperties = { display: "grid", gap: 6, fontSize: 14, fontWeight: 600 };
const SECTION: CSSProperties = { display: "grid", gap: 10 };
const HEADING: CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600 };
const ROW: CSSProperties = {
  display: "grid",
  gridTemplateColumns:
    "minmax(140px, 1.2fr) minmax(120px, 1fr) minmax(140px, 1fr) auto auto minmax(140px, 1.4fr) auto",
  alignItems: "center",
  gap: 8,
};
const CHECK: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  fontSize: 14,
  whiteSpace: "nowrap",
};
const RELATION_ROW: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(160px, 1fr) minmax(140px, 200px) auto",
  alignItems: "center",
  gap: 8,
};

const CARDINALITY_KEYS: Readonly<Record<DataCardinality, string>> = {
  "1-1": "data.cardinality.oneOne",
  "1-0..1": "data.cardinality.oneOptional",
  "1-n": "data.cardinality.oneMany",
  "n-1": "data.cardinality.manyOne",
  "n-n": "data.cardinality.manyMany",
};

type Load =
  | { readonly phase: "loading" }
  | { readonly phase: "missing" }
  | {
      readonly phase: "ready";
      readonly draft: TableDraft;
      readonly baseVersion: number | null;
      readonly canWrite: boolean;
      readonly groups: DeliverableGroups["groups"];
      readonly tables: string[];
    };

/** The words of a failed save: the module's own refusal with its field, else what the person can do. */
function failureOf(t: DeliverableTranslate, failure: { key: string; params: object } | undefined) {
  if (failure?.key.startsWith("data."))
    return t(failure.key, failure.params as Record<string, unknown>);
  if (failure?.key === "kit.error.editedMeanwhile") return t("data.editor.conflict");
  if (failure?.key === "kit.error.invalidInput") return t("data.editor.invalid");
  if (failure?.key.startsWith("kit.deliverable.error.")) return t("data.editor.locked");
  return t("data.editor.failed");
}

export interface TableEditorProps {
  readonly t: DeliverableTranslate;
  /** The table changed (its key), or null for a new one. */
  readonly id: string | null;
  /** The domain a new table starts in (the open group), or null. */
  readonly group: string | null;
  /** Back to where the person was (the table's page, or the group). */
  onClose(): void;
  /** Opens a section of the window. */
  onSection(section: string): void;
  /** The table was saved: its page. */
  onSaved(id: string, group: string | null): void;
}

/**
 * A table changed by hand (KO-1304): its name, role and domain, its fields (name, type from the closed list, the table
 * it cites, required, personal, note) and its relations. The server checks that every table cited exists and refuses
 * the save with the field's name otherwise.
 */
export function TableEditor({ t, id, group, onClose, onSection, onSaved }: TableEditorProps) {
  const host = useModuleHost();
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { call, projectId } = host;

  useEffect(() => {
    let live = true;
    const ask = <Output,>(operation: string, input: Record<string, unknown> = {}) =>
      call<Output>(`data.${operation}`, { projectId, ...input });
    Promise.all([
      id === null
        ? Promise.resolve(null)
        : ask<DeliverableItemPage>("item", { section: "tables", id }),
      ask<DeliverableGroups>("groups", { section: "tables" }),
      ask<DataDiagram>("diagram"),
    ]).then(
      ([item, groups, diagram]) => {
        if (!live) return;
        const tables = [
          ...diagram.domains.flatMap((domain) => domain.tables),
          ...diagram.ungrouped,
        ].map((table) => table.id);
        setLoad({
          phase: "ready",
          draft: item ? draftOf(item.data) : { ...EMPTY, group: group ?? "" },
          baseVersion: item?.item.version ?? null,
          canWrite: item ? item.canWrite : true,
          groups: groups.groups,
          tables: [...new Set(tables)].sort(),
        });
      },
      () => live && setLoad({ phase: "missing" }),
    );
    return () => {
      live = false;
    };
  }, [call, projectId, id, group]);

  const sidebar = (
    <WindowSidebarSection
      label={t("data.app.title")}
      hideLabel
      entries={dataView.sections.map((section) => ({
        id: section.id,
        label: t(section.title),
        icon: section.icon,
        current: section.id === "tables",
        onSelect: () => onSection(section.id),
      }))}
    />
  );
  const heading = id === null ? t("data.editor.newTitle") : t("data.editor.title", { table: id });
  const trail = (
    <WindowBreadcrumb
      label={t("data.app.title")}
      items={[
        { id: "app", label: t("data.app.title"), onSelect: () => onSection("diagram") },
        { id: "tables", label: t("data.section.tables"), onSelect: () => onSection("tables") },
        { id: "edit", label: heading },
      ]}
    />
  );
  if (load.phase !== "ready") {
    return (
      <>
        {trail}
        {sidebar}
        <div className="ko-deliverable-page">
          <DeliverableHeader
            title={heading}
            back={{ label: t("data.editor.cancel"), onBack: onClose }}
          />
          {load.phase === "loading" ? (
            <SkeletonList label={t("data.editor.loading")} />
          ) : (
            <p role="alert">{t("data.editor.missing")}</p>
          )}
        </div>
      </>
    );
  }
  const { draft } = load;
  const set = (next: Partial<TableDraft>) => setLoad({ ...load, draft: { ...draft, ...next } });
  const setField = (index: number, next: Partial<FieldDraft>) =>
    set({
      fields: draft.fields.map((field, at) => (at === index ? { ...field, ...next } : field)),
    });
  const setRelation = (index: number, next: Partial<TableDraft["relations"][number]>) =>
    set({
      relations: draft.relations.map((relation, at) =>
        at === index ? { ...relation, ...next } : relation,
      ),
    });
  const others = load.tables.filter((table) => table !== id);
  const cited = id === null ? others : [id, ...others];

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || load.phase !== "ready") return;
    setBusy(true);
    setFailure(null);
    const ask = <Output,>(operation: string, input: Record<string, unknown>) =>
      call<Output>(`data.${operation}`, { projectId, section: "tables", ...input });
    try {
      const chosen = draft.group === "" ? null : draft.group;
      if (id === null || load.baseVersion === null) {
        const made = await ask<{ item: { id: string } }>("createItem", {
          ...(chosen ? { group: chosen } : {}),
          data: dataOf(draft),
        });
        onSaved(made.item.id, chosen);
        return;
      }
      const saved = await ask<{ item: { version: number; group: string | null } }>("updateItem", {
        id,
        baseVersion: load.baseVersion,
        data: dataOf(draft),
      });
      if (saved.item.group !== chosen) {
        await ask("moveItem", { id, baseVersion: saved.item.version, group: chosen });
      }
      onSaved(id, chosen);
    } catch (error) {
      setFailure(failureOf(t, host.errorOf(error)));
      setBusy(false);
    }
  }

  return (
    <>
      {trail}
      {sidebar}
      <form
        className="ko-deliverable-page"
        onSubmit={(event) => void save(event)}
        aria-label={heading}
      >
        <DeliverableHeader
          title={heading}
          subtitle={t("data.editor.lead")}
          back={{ label: t("data.editor.cancel"), onBack: onClose }}
        />
        {load.canWrite ? null : <p role="status">{t("data.editor.locked")}</p>}
        <fieldset
          disabled={busy || !load.canWrite}
          style={{ display: "grid", gap: 20, margin: 0, padding: 0, border: 0 }}
        >
          <div
            style={{
              display: "grid",
              gap: 12,
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            }}
          >
            <label style={LABEL}>
              {t("data.editor.name")}
              <input
                style={INPUT}
                value={draft.title}
                maxLength={120}
                required
                onChange={(event) => set({ title: event.target.value })}
              />
            </label>
            <label style={LABEL}>
              {t("data.editor.domain")}
              <select
                style={INPUT}
                value={draft.group}
                onChange={(event) => set({ group: event.target.value })}
              >
                <option value="">{t("data.editor.noDomain")}</option>
                {load.groups.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label style={LABEL}>
            {t("data.editor.role")}
            <input
              style={INPUT}
              value={draft.role}
              maxLength={500}
              onChange={(event) => set({ role: event.target.value })}
            />
          </label>
          <section style={SECTION} aria-label={t("data.editor.fields")}>
            <h2 style={HEADING}>{t("data.editor.fields")}</h2>
            {draft.fields.map((field, index) => {
              const rank = index + 1;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a field is its place in the table while its name is typed.
                <div key={index} style={ROW}>
                  <input
                    aria-label={t("data.editor.fieldName", { index: rank })}
                    style={MONO_INPUT}
                    value={field.name}
                    maxLength={63}
                    required
                    pattern="[a-z_][a-z0-9_]*"
                    onChange={(event) => setField(index, { name: event.target.value })}
                  />
                  <select
                    aria-label={t("data.editor.type", { index: rank })}
                    style={INPUT}
                    value={field.reference ? "uuid" : field.type}
                    disabled={field.reference !== ""}
                    onChange={(event) =>
                      setField(index, { type: event.target.value as DataFieldType })
                    }
                  >
                    {DATA_FIELD_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {t(`data.type.${type}`)}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t("data.editor.reference", { index: rank })}
                    style={INPUT}
                    value={field.reference}
                    onChange={(event) =>
                      setField(index, {
                        reference: event.target.value,
                        ...(event.target.value ? { type: "uuid" as const } : {}),
                      })
                    }
                  >
                    <option value="">{t("data.editor.noReference")}</option>
                    {[...new Set([...cited, ...(field.reference ? [field.reference] : [])])].map(
                      (table) => (
                        <option key={table} value={table}>
                          {`→ ${table}`}
                        </option>
                      ),
                    )}
                  </select>
                  <label style={CHECK}>
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(event) => setField(index, { required: event.target.checked })}
                    />
                    {t("data.editor.required")}
                  </label>
                  <label style={CHECK}>
                    <input
                      type="checkbox"
                      checked={field.personal}
                      onChange={(event) => setField(index, { personal: event.target.checked })}
                    />
                    {t("data.editor.personal")}
                  </label>
                  <input
                    aria-label={t("data.editor.note", { index: rank })}
                    style={INPUT}
                    value={field.note}
                    maxLength={300}
                    onChange={(event) => setField(index, { note: event.target.value })}
                  />
                  <IconButton
                    icon="close"
                    label={t("data.editor.removeField", { index: rank })}
                    onClick={() => set({ fields: draft.fields.filter((_, at) => at !== index) })}
                  />
                </div>
              );
            })}
            <div>
              <Button
                icon="add"
                size="sm"
                onClick={() =>
                  set({
                    fields: [
                      ...draft.fields,
                      {
                        name: "",
                        type: "text",
                        required: false,
                        note: "",
                        reference: "",
                        personal: false,
                      },
                    ],
                  })
                }
              >
                {t("data.editor.addField")}
              </Button>
            </div>
          </section>
          <section style={SECTION} aria-label={t("data.editor.relations")}>
            <h2 style={HEADING}>{t("data.editor.relations")}</h2>
            {draft.relations.map((relation, index) => {
              const rank = index + 1;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: a relation is its place in the list while it is chosen.
                <div key={index} style={RELATION_ROW}>
                  <select
                    aria-label={t("data.editor.target", { index: rank })}
                    style={MONO_INPUT}
                    value={relation.target}
                    onChange={(event) => setRelation(index, { target: event.target.value })}
                  >
                    {[...new Set([...cited, relation.target])].map((table) => (
                      <option key={table} value={table}>
                        {table}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t("data.editor.cardinality", { index: rank })}
                    style={INPUT}
                    value={relation.cardinality}
                    onChange={(event) =>
                      setRelation(index, { cardinality: event.target.value as DataCardinality })
                    }
                  >
                    {DATA_CARDINALITIES.map((cardinality) => (
                      <option key={cardinality} value={cardinality}>
                        {t(CARDINALITY_KEYS[cardinality])}
                      </option>
                    ))}
                  </select>
                  <IconButton
                    icon="close"
                    label={t("data.editor.removeRelation", { index: rank })}
                    onClick={() =>
                      set({ relations: draft.relations.filter((_, at) => at !== index) })
                    }
                  />
                </div>
              );
            })}
            {cited.length > 0 ? (
              <div>
                <Button
                  icon="add"
                  size="sm"
                  onClick={() =>
                    set({
                      relations: [
                        ...draft.relations,
                        { target: cited[0] as string, cardinality: "n-1" },
                      ],
                    })
                  }
                >
                  {t("data.editor.addRelation")}
                </Button>
              </div>
            ) : null}
          </section>
        </fieldset>
        {failure ? (
          <p role="alert" style={{ margin: 0, color: "var(--ko-danger-text)" }}>
            {failure}
          </p>
        ) : null}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button onClick={onClose}>{t("data.editor.cancel")}</Button>
          <Button type="submit" variant="primary" disabled={busy || !load.canWrite}>
            {busy ? t("data.editor.saving") : t("data.editor.save")}
          </Button>
        </div>
      </form>
    </>
  );
}
