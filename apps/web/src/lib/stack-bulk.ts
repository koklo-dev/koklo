import { SPEC_BATCH_OPERATIONS_MAX, type SpecOperation, type StackSummary } from "@koklo/contract";
import { BULK_NOTHING, bulkOverflowText, STACK_LAYERS } from "./technical-labels.ts";

/** Ce que la sélection groupée lit d'un choix à trancher. */
export type BulkChoice = Pick<
  StackSummary,
  "specId" | "role" | "layer" | "status" | "components" | "options" | "recommended"
>;

/**
 * Saisie brute : cases cochées et options retenues. Jamais effacée quand la liste change : ce qui s'affiche et part se
 * déduit des choix chargés (B860).
 */
export interface BulkState {
  checked: Readonly<Record<string, boolean>>;
  picks: Readonly<Record<string, string>>;
}

export const EMPTY_BULK: BulkState = { checked: {}, picks: {} };

export interface BulkRow<C extends BulkChoice = BulkChoice> {
  choice: C;
  checked: boolean;
  /** Option montrée comme retenue : toujours une option du choix, ou aucune. */
  pick: string | undefined;
}

export type CheckState = boolean | "indeterminate";

type StackOperation = Extract<SpecOperation, { kind: "stack.update" }>;

export const openChoicesOf = <C extends BulkChoice>(items: readonly C[]): C[] =>
  items.filter((item) => item.status === "open");

/** L'option choisie, sinon la recommandée ; une option choisie puis retirée ne laisse pas place à la recommandée. */
function pickOf(choice: BulkChoice, picks: BulkState["picks"]): string | undefined {
  const wanted = picks[choice.specId] ?? choice.recommended;
  return wanted !== undefined && choice.options.includes(wanted) ? wanted : undefined;
}

export const bulkRowsOf = <C extends BulkChoice>(
  choices: readonly C[],
  state: BulkState,
): BulkRow<C>[] =>
  choices.map((choice) => ({
    choice,
    checked: state.checked[choice.specId] === true,
    pick: pickOf(choice, state.picks),
  }));

export function checkStateOf(rows: readonly BulkRow[]): CheckState {
  const checked = rows.filter((row) => row.checked).length;
  if (checked === 0) return false;
  return checked === rows.length ? true : "indeterminate";
}

/** Coche ou décoche des lignes ; cocher fige l'option montrée, qu'une nouvelle recommandée ne remplace plus. */
export function setChecked(state: BulkState, rows: readonly BulkRow[], value: boolean): BulkState {
  const checked = { ...state.checked };
  const picks = { ...state.picks };
  for (const { choice, pick } of rows) {
    checked[choice.specId] = value;
    if (value && pick !== undefined) picks[choice.specId] = pick;
  }
  return { checked, picks };
}

/** Case d'une couche ou « Tout sélectionner » : tout cocher, sauf si tout l'est (alors décocher). */
export const toggleRows = (state: BulkState, rows: readonly BulkRow[]): BulkState =>
  setChecked(state, rows, checkStateOf(rows) !== true);

/** Retenir une option ne coche pas le choix. */
export const pickOption = (state: BulkState, id: string, option: string): BulkState => ({
  ...state,
  picks: { ...state.picks, [id]: option },
});

/** Une case cochée, ou une option autre que la recommandée : fermer demande confirmation. */
export const hasBulkInput = (rows: readonly BulkRow[], state: BulkState): boolean =>
  Object.values(state.checked).includes(true) ||
  rows.some(({ choice }) => {
    const picked = state.picks[choice.specId];
    return picked !== undefined && picked !== choice.recommended;
  });

/** Sections par couche, dans l'ordre des couches ; une couche sans ligne n'apparaît pas. */
export const bulkGroupsOf = <C extends BulkChoice>(rows: readonly BulkRow<C>[]) =>
  STACK_LAYERS.map((layer) => ({
    layer,
    rows: rows.filter((row) => row.choice.layer === layer),
  })).filter((group) => group.rows.length > 0);

/** Une `stack.update` par choix coché, encore à trancher et doté d'une option, dans l'ordre de la liste. */
export const bulkOperationsOf = (rows: readonly BulkRow[]): StackOperation[] =>
  rows.flatMap(({ choice, checked, pick }) =>
    checked && pick !== undefined
      ? [{ kind: "stack.update", specId: choice.specId, status: "chosen", choice: pick }]
      : [],
  );

/** Choix cochés absents de la liste complète : tranchés ou retirés depuis. */
export function goneCountOf(state: BulkState, choices: readonly BulkChoice[]): number {
  const listed = new Set(choices.map((choice) => choice.specId));
  return Object.entries(state.checked).filter(([id, checked]) => checked && !listed.has(id)).length;
}

/** Pourquoi `count` choix ne peuvent pas partir en un lot. */
export function bulkBlockOf(count: number): string | null {
  if (count === 0) return BULK_NOTHING;
  const over = count - SPEC_BATCH_OPERATIONS_MAX;
  return over > 0 ? bulkOverflowText(over) : null;
}
