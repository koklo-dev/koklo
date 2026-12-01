"use client";

import type { FormIssue } from "../lib/feature-form.ts";
import type { Content } from "../lib/proposal-content-merge.ts";
import { AreaField } from "./domain-form-fields.tsx";
import type { ProposalForm } from "./proposal-form-sheet.tsx";

export interface TextEntry {
  key: string;
  label: string;
  value: string;
  max: number;
  rows: number;
}

type Texts = Record<string, string>;

/** Correction d'une proposition faite de textes seuls (droit, exigence ASVS, résumé client), sans formulaire propre. */
export function textForm(
  title: string,
  entries: readonly TextEntry[],
  contentOf: (texts: Texts) => Content,
): ProposalForm<object> {
  const issuesOf = (values: object): FormIssue[] =>
    entries.flatMap(({ key, max }) => {
      const length = ((values as Texts)[key] ?? "").trim().length;
      if (length === 0) return [{ field: key, message: "Ce champ est obligatoire." }];
      return length > max ? [{ field: key, message: `Au plus ${max} caractères.` }] : [];
    });
  return {
    config: {
      icon: "edit",
      noun: { edit: title },
      bodyLabel: title,
      labels: Object.fromEntries(entries.map(({ key, label }) => [key, label])),
      fields: ({ values, set, issues, readOnly }) =>
        entries.map(({ key, label, rows }) => (
          <AreaField
            key={key}
            field={key}
            label={label}
            required
            rows={rows}
            issues={issues}
            readOnly={readOnly}
            value={(values as Texts)[key] ?? ""}
            onChange={(value) => set({ [key]: value })}
          />
        )),
    },
    start: Object.fromEntries(entries.map(({ key, value }) => [key, value])),
    editing: true,
    issuesOf,
    contentOf: (values) =>
      contentOf(
        Object.fromEntries(
          Object.entries(values as Texts).map(([key, value]) => [key, value.trim()]),
        ),
      ),
  };
}
