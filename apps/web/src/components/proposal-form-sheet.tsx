"use client";

import { type IconName, SpecItemSheet } from "@koklo/ui";
import { type ReactNode, useState } from "react";
import type { FormIssue } from "../lib/feature-form.ts";
import { PROPOSAL_FORM } from "../lib/proposal-form-labels.ts";
import { domainFieldId } from "./domain-form-fields.tsx";
import { type FieldsContext, Summary } from "./domain-form-sheet.tsx";

type Content = Record<string, unknown>;

/** Ce qu'une feuille d'élément apporte à la correction : son cadre et ses champs (tout `DomainFormConfig` convient). */
export interface FormShell<V> {
  icon: IconName;
  noun: { edit: string };
  bodyLabel: string;
  labels: Record<string, string>;
  fields: (context: FieldsContext<V>) => ReactNode;
}

/** Correction d'une proposition d'un type : son formulaire, la saisie de départ et le contenu qui en revient. */
export interface ProposalForm<V> {
  config: FormShell<V>;
  start: V;
  /** Élément existant : son identifiant ne change pas. */
  editing: boolean;
  issuesOf: (values: V) => FormIssue[];
  contentOf: (values: V) => Content;
}

interface Props<V> {
  projectId: string;
  /** Identifiant lisible de la proposition (pied du panneau). */
  reference: string;
  form: ProposalForm<V>;
  onSave: (content: Content) => void;
  onClose: () => void;
}

/**
 * Corriger une proposition de l'agent avant de l'accepter (TK-115m) : le formulaire d'un élément enregistré, prérempli.
 * Rien n'est écrit : la version corrigée remplace la proposition, puis part avec « Enregistrer ».
 */
export function ProposalFormSheet<V>({ projectId, reference, form, onSave, onClose }: Props<V>) {
  const { config, start } = form;
  const [values, setValues] = useState<V>(start);
  const [attempt, setAttempt] = useState(0);
  const dirty = JSON.stringify(values) !== JSON.stringify(start);
  const issues = attempt > 0 ? form.issuesOf(values) : [];
  const save = () => {
    setAttempt((n) => n + 1);
    if (form.issuesOf(values).length === 0) onSave(form.contentOf(values));
  };
  return (
    <SpecItemSheet
      open
      mode="edit"
      icon={config.icon}
      title={config.noun.edit}
      subtitle={PROPOSAL_FORM.subtitle}
      closeLabel={PROPOSAL_FORM.close}
      bodyLabel={config.bodyLabel}
      file={reference}
      commitNote={PROPOSAL_FORM.note}
      saveLabel={PROPOSAL_FORM.save}
      dirty={dirty}
      saveDisabled={!dirty}
      onSave={save}
      onClose={onClose}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        const first = Object.keys(config.labels)[0] ?? "";
        document.getElementById(domainFieldId(first))?.focus();
      }}
      {...(issues.length > 0
        ? { errorSummary: <Summary issues={issues} config={config} attempt={attempt} /> }
        : {})}
    >
      {config.fields({
        projectId,
        values,
        set: (patch) => setValues((current) => ({ ...current, ...patch })),
        issues,
        readOnly: false,
        editing: form.editing,
        proposal: true,
        filled: new Set(),
      })}
    </SpecItemSheet>
  );
}
