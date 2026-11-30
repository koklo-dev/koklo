"use client";

import { Checkbox, Label, RadioCard, RadioCardGroup } from "@koklo/ui";
import { type Dispatch, type SetStateAction, useId } from "react";
import {
  type BulkRow,
  type BulkState,
  bulkGroupsOf,
  type CheckState,
  checkStateOf,
  pickOption,
  setChecked,
  toggleRows,
} from "../lib/stack-bulk.ts";
import {
  BULK_NO_PICK,
  bulkLayerText,
  bulkOptionsLabel,
  forTextOf,
  RECOMMENDED,
  STACK_LAYER_LABELS,
} from "../lib/technical-labels.ts";
import { STACK_FIELD_LABEL } from "./technical-stack-fiche.tsx";

interface Editing {
  disabled: boolean;
  onChange: Dispatch<SetStateAction<BulkState>>;
}

/** Case d'une couche ou « Tout sélectionner » : trois états et libellé cliquable. */
export function BulkGroupCheck({
  id,
  label,
  state,
  disabled,
  onToggle,
}: {
  id: string;
  label: string;
  state: CheckState;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Checkbox id={id} checked={state} disabled={disabled} onCheckedChange={onToggle} />
      <Label htmlFor={id} className="min-h-11 min-w-0 leading-normal">
        {label}
      </Label>
    </div>
  );
}

/** Case et identité d'un choix : nommée par son rôle et son identifiant. */
function ChoiceCheck({ row, disabled, onChange }: Editing & { row: BulkRow }) {
  const id = useId();
  const nameId = `${id}-name`;
  const tagId = `${id}-tag`;
  const { choice, checked } = row;
  return (
    <div className="flex min-w-0 items-start gap-2">
      <Checkbox
        id={id}
        className="mt-2"
        checked={checked}
        disabled={disabled}
        aria-labelledby={`${nameId} ${tagId}`}
        onCheckedChange={(value) => onChange((state) => setChecked(state, [row], value === true))}
      />
      <Label
        htmlFor={id}
        className="min-h-11 min-w-0 flex-1 flex-col items-start justify-center gap-0.5 leading-normal"
      >
        <span id={nameId} className="min-w-0 break-words text-body font-semibold">
          {choice.role}
        </span>
        <span className="flex min-w-0 flex-wrap gap-x-2 text-caption font-normal text-muted-foreground">
          <span className="min-w-0 break-words">{forTextOf(choice.components)}</span>
          <span id={tagId} className="break-all font-mono text-code-sm">
            {choice.specId}
          </span>
        </span>
      </Label>
    </div>
  );
}

function ChoiceRow({ row, disabled, onChange }: Editing & { row: BulkRow }) {
  const { choice, checked, pick } = row;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <ChoiceCheck row={row} disabled={disabled} onChange={onChange} />
      <RadioCardGroup
        aria-label={bulkOptionsLabel(choice.role)}
        value={pick ?? ""}
        disabled={disabled}
        onValueChange={(option) => onChange((state) => pickOption(state, choice.specId, option))}
      >
        {choice.options.map((option) => (
          <RadioCard
            key={option}
            value={option}
            density="compact"
            className="max-md:min-h-11"
            title={<span className="min-w-0 break-words">{option}</span>}
            {...(option === choice.recommended ? { badge: RECOMMENDED } : {})}
          />
        ))}
      </RadioCardGroup>
      {checked && pick === undefined ? (
        <p className="text-caption text-status-pending-foreground">{BULK_NO_PICK}</p>
      ) : null}
    </div>
  );
}

function LayerSection({
  label,
  rows,
  disabled,
  onChange,
}: Editing & { label: string; rows: BulkRow[] }) {
  const id = useId();
  const titleId = `${id}-title`;
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <span id={titleId} className={STACK_FIELD_LABEL}>
          {label}
        </span>
        <BulkGroupCheck
          id={id}
          label={bulkLayerText(label)}
          state={checkStateOf(rows)}
          disabled={disabled}
          onToggle={() => onChange((state) => toggleRows(state, rows))}
        />
      </div>
      {rows.map((row) => (
        <ChoiceRow key={row.choice.specId} row={row} disabled={disabled} onChange={onChange} />
      ))}
    </section>
  );
}

/** Les choix à trancher, rangés par couche. */
export function BulkLayers({ rows, ...editing }: Editing & { rows: BulkRow[] }) {
  return bulkGroupsOf(rows).map((group) => (
    <LayerSection
      key={group.layer}
      label={STACK_LAYER_LABELS[group.layer]}
      rows={group.rows}
      {...editing}
    />
  ));
}
