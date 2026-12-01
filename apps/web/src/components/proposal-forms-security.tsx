import { type Content, records, str } from "../lib/proposal-content-merge.ts";
import { CARD_TITLES } from "../lib/security-labels.ts";
import type { ProposalForm } from "./proposal-form-sheet.tsx";
import { type TextEntry, textForm } from "./proposal-text-form.tsx";

const SUMMARY_KEYS = ["location", "protection", "access", "signIn", "checks", "incident"] as const;
/** Longueurs du schéma des propositions de Sécurité. */
const MAX = { summary: 2000, line: 300, answer: 1000, value: 500 };

const summaryForm = (content: Content) =>
  textForm(
    "Modifier le résumé client",
    SUMMARY_KEYS.map((key) => ({
      key,
      label: CARD_TITLES[key],
      value: str(content[key]),
      max: MAX.summary,
      rows: 3,
    })),
    (texts) => ({ ...content, ...texts }),
  );

function rightForm(content: Content) {
  const key = content.ownershipRule === undefined ? "restriction" : "ownershipRule";
  const label = key === "restriction" ? "Restriction" : "Règle de propriété";
  return textForm(
    `Modifier la ${label.toLowerCase()}`,
    [{ key, label, value: str(content[key]), max: MAX.line, rows: 2 }],
    (texts) => ({ ...content, ...texts }),
  );
}

/** Une exigence (intitulé et réponse), ou les faits « Secrets et dépendances » (une valeur par fait). */
function asvsForm(content: Content) {
  const requirement = content.requirement as Content | undefined;
  if (requirement) {
    const entries: TextEntry[] = [
      { key: "title", label: "Exigence", value: str(requirement.title), max: MAX.line, rows: 2 },
    ];
    if (requirement.answer !== undefined) {
      const value = str(requirement.answer);
      entries.push({ key: "answer", label: "Réponse", value, max: MAX.answer, rows: 4 });
    }
    return textForm("Modifier l'exigence", entries, (texts) => ({
      requirement: { ...requirement, ...texts },
    }));
  }
  const facts = records(content.facts);
  return textForm(
    "Modifier les faits",
    facts.map((fact, index) => ({
      key: `fact-${index}`,
      label: str(fact.label),
      value: str(fact.value),
      max: MAX.value,
      rows: 2,
    })),
    (texts) => ({
      facts: facts.map((fact, index) => ({ ...fact, value: texts[`fact-${index}`] })),
    }),
  );
}

/** Types de la Sécurité sans formulaire d'élément : leurs textes se corrigent un à un. */
export const SECURITY_TEXT_FORMS: Record<string, (content: Content) => ProposalForm<object>> = {
  summary: summaryForm,
  right: rightForm,
  asvs: asvsForm,
};
