import { Icon } from "../components/icon.tsx";
import { Segmented } from "../components/segmented.tsx";

export interface DeliverableSheetProps {
  /** The sheet's accessible name (`Fiche de rendez_vous`). */
  label: string;
  /** Its rows, labels already in the reader's language: `Domaine` · `Réservations`. */
  rows: readonly { label: string; value: string }[];
  /** The table it holds (a data table's fields), headers already translated; its title above it (`Champs`). */
  table?: {
    title: string;
    columns: readonly string[];
    rows: readonly (readonly string[])[];
  } | null;
}

/**
 * An item's sheet (board FinDonneesTable): its rows as label and value, then its table. The table's first column is
 * the key, in mono; a cell that names another item (`→ clientes`) is a reference, in the accent.
 */
export function DeliverableSheet({ label, rows, table }: DeliverableSheetProps) {
  return (
    <div className="ko-deliverable-sheet">
      {rows.length > 0 ? (
        <dl className="ko-deliverable-sheet__rows" aria-label={label}>
          {rows.map((row, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a sheet's rows are fixed by its kind, labels may repeat.
            <div key={index} className="ko-deliverable-sheet__row">
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {table && table.rows.length > 0 ? (
        <div className="ko-deliverable-sheet__part">
          <h2 className="ko-deliverable-sheet__heading">{table.title}</h2>
          <div className="ko-table ko-deliverable-sheet__table">
            <table aria-label={table.title}>
              <thead>
                <tr>
                  {table.columns.map((column, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: headers are positional.
                    <th key={index} scope="col">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((cells, row) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional (two fields may share a name while typed).
                  <tr key={row}>
                    {cells.map((cell, index) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: cells are positional.
                      <td key={index} className={cellClassOf(cell, index)}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** A reference to another item starts with an arrow (`→ clientes`). */
export const isReference = (cell: string) => cell.trimStart().startsWith("→");

const cellClassOf = (cell: string, index: number) =>
  index === 0
    ? "ko-deliverable-sheet__key"
    : isReference(cell)
      ? "ko-deliverable-sheet__reference"
      : undefined;

export interface DeliverableCodeProps {
  /** Above the block: `YAML · ce qui est dans le dépôt`. */
  title: string;
  /** The exact file; null when the repository does not hold it yet. */
  code: string | null;
  /** Said instead when there is no file (`Pas encore dans le dépôt.`). */
  missing: string;
}

/** The exact file the commit writes, in the mono face on the dark block of the boards (FinDonneesYaml). */
export function DeliverableCode({ title, code, missing }: DeliverableCodeProps) {
  return (
    <section className="ko-deliverable-sheet__part" aria-label={title}>
      <h2 className="ko-deliverable-sheet__heading">{title}</h2>
      {code === null ? (
        <p className="ko-deliverable-sheet__missing">{missing}</p>
      ) : (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a long file scrolls, and the keyboard must reach it.
        <pre className="ko-deliverable-code" tabIndex={0}>
          <code>{code}</code>
        </pre>
      )}
    </section>
  );
}

export interface DeliverableNoticesProps {
  /** The list's accessible name (`Vérifications de la fiche`). */
  label: string;
  /** What the sheet should warn of, one sentence each, already in the reader's language. */
  notices: readonly string[];
}

/**
 * What an item's sheet warns of (KO-1309: a field Data does not hold, an operation nobody calls): one amber line each,
 * with the `warning` icon. Nothing when there is nothing to say.
 */
export function DeliverableNotices({ label, notices }: DeliverableNoticesProps) {
  if (notices.length === 0) return null;
  return (
    <ul className="ko-deliverable-notices" aria-label={label}>
      {notices.map((notice) => (
        <li key={notice} className="ko-deliverable-notice">
          <Icon name="warning" size={18} />
          <span>{notice}</span>
        </li>
      ))}
    </ul>
  );
}

export interface DeliverableViewSwitchProps {
  /** `Affichage`. */
  label: string;
  /** `Fiche`, `YAML`. */
  sheet: string;
  yaml: string;
  value: "sheet" | "yaml";
  onChange: (value: "sheet" | "yaml") => void;
}

/** The `Fiche` / `YAML` choice of an item's page: the bar's pill (`ko-segmented--bar`). */
export function DeliverableViewSwitch({
  label,
  sheet,
  yaml,
  value,
  onChange,
}: DeliverableViewSwitchProps) {
  return (
    <Segmented
      label={label}
      className="ko-segmented--bar ko-deliverable-switch"
      options={[
        { value: "sheet", label: sheet },
        { value: "yaml", label: yaml },
      ]}
      value={value}
      onValueChange={(next) => onChange(next === "yaml" ? "yaml" : "sheet")}
    />
  );
}

export interface DeliverableSectionPickerProps {
  /** `Section`. */
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}

/**
 * The sections as a picker, for a window too narrow for its sidebar's words (a phone): shown only there, by the
 * window's container query, above the page.
 */
export function DeliverableSectionPicker({
  label,
  value,
  options,
  onChange,
}: DeliverableSectionPickerProps) {
  return (
    <label className="ko-deliverable-picker">
      <span className="ko-visually-hidden">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
