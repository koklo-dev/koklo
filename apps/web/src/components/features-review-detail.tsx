"use client";

import {
  Button,
  ProposalCriterion,
  type ProposalDecision,
  ProposalDetail,
  ProposalDetailSection,
  type ProposalReviewItem,
} from "@koklo/ui";
import { useState } from "react";
import type { AiErrorView } from "../lib/ai-errors.ts";
import type { FormIssue } from "../lib/feature-form.ts";
import { editedContentOf, editValuesOf, issuesOf } from "../lib/proposal-edit.ts";
import { refOf } from "../lib/proposal-labels.ts";
import { technicalWhyOf } from "../lib/proposal-technical.ts";
import type { ProposalOutput } from "../lib/proposal-types.ts";
import type { EditValues } from "../lib/proposal-validation.ts";
import { SECTION_ACCEPT_EDITED, SECTION_CANCEL_EDITED } from "../lib/section-edit.ts";
import { asRetained } from "../lib/stack-review.ts";
import { AiErrorNotice } from "./ai-error-notice.tsx";
import { DomainProposalContent, reviewMetaOf } from "./features-review-content.tsx";
import { useProposalCorrection } from "./proposal-correction.ts";
import { ProposalCriteriaEditor } from "./proposal-criteria-editor.tsx";
import { ProposalEditor } from "./proposal-editor.tsx";
import { ProposalFormSheet } from "./proposal-form-sheet.tsx";
import { ProposalIssues } from "./proposal-issues.tsx";
import { SectionEditor } from "./spec-section-editor.tsx";
import { ReviewStackChoice } from "./technical-review-choice.tsx";

const STEP_LABELS: Record<string, string> = {
  etant_donne: "Étant donné",
  quand: "Quand",
  alors: "Alors",
  et: "Et",
};

type Criterion = { title?: unknown; steps?: Array<{ type?: unknown; text?: unknown }> };
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** Contenu en lecture : tout est rendu en nœuds texte (jamais de lien, de balise ni d'image : sortie du modèle hostile). */
function Content({ proposal }: { proposal: ProposalOutput }) {
  const { content } = proposal;
  const criteria = (Array.isArray(content.criteria) ? content.criteria : []) as Criterion[];
  const description = text(content.description);
  return (
    <>
      {description ? <p className="whitespace-pre-line text-body">{description}</p> : null}
      <ProposalDetailSection title="Critères d'acceptation">
        <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
          {criteria.map((criterion, index) => (
            <ProposalCriterion
              // biome-ignore lint/suspicious/noArrayIndexKey: critères d'une proposition, ordre fixe
              key={index}
              id={`AC-${index + 1}`}
              title={text(criterion.title)}
              steps={(criterion.steps ?? []).map((step) => ({
                label: STEP_LABELS[text(step.type)] ?? "Et",
                text: text(step.text),
              }))}
            />
          ))}
        </ol>
      </ProposalDetailSection>
    </>
  );
}

/** Édition sur place : mêmes éditeurs que le cadrage, « Terminer » valide puis accepte avec le contenu corrigé. */
function Editing({
  proposal,
  onFinish,
  onCancel,
  announce,
}: {
  proposal: ProposalOutput;
  onFinish: (edited: Record<string, unknown>) => void;
  onCancel: () => void;
  announce: (text: string) => void;
}) {
  const [values, setValues] = useState<EditValues>(() => editValuesOf(proposal));
  const [issues, setIssues] = useState<FormIssue[]>([]);
  const finish = () => {
    const found = issuesOf(values);
    setIssues(found);
    if (found.length === 0) onFinish(editedContentOf(proposal, values));
  };
  if (proposal.kind === "doc_section") {
    const text = String(proposal.content.markdown ?? "");
    return (
      <SectionEditor
        title={proposal.title}
        start={text}
        base=""
        saveLabel={SECTION_ACCEPT_EDITED}
        cancelLabel={SECTION_CANCEL_EDITED}
        onSave={(markdown) => onFinish({ ...proposal.content, markdown })}
        onCancel={onCancel}
      />
    );
  }
  if (proposal.kind === "criteria") {
    return (
      <div className="flex flex-col gap-4">
        <ProposalIssues proposalId={proposal.id} issues={issues} />
        <ProposalCriteriaEditor
          proposalId={proposal.id}
          criteria={values.criteria}
          onChange={(criteria) => setValues({ ...values, criteria })}
          error={(field) => issues.find((issue) => issue.field === field)?.message}
          announce={announce}
        />
        <div className="flex gap-2">
          <Button type="button" className="h-11 md:h-9" onClick={finish}>
            Terminer la modification
          </Button>
          <Button type="button" variant="outline" className="h-11 md:h-9" onClick={onCancel}>
            Annuler les modifications
          </Button>
        </div>
      </div>
    );
  }
  return (
    <ProposalEditor
      proposalId={proposal.id}
      values={values}
      onChange={setValues}
      issues={issues}
      onFinish={finish}
      onCancel={onCancel}
      announce={announce}
    />
  );
}

export interface ReviewDetailProps {
  projectId: string;
  proposal: ProposalOutput;
  item: ProposalReviewItem;
  onDecide: (id: string, decision: ProposalDecision, edited?: Record<string, unknown>) => void;
  onRevise: (id: string, instruction: string) => void;
  reviseBusy: boolean;
  reviseError: AiErrorView | null;
  announce: (text: string) => void;
  /** Option d'un choix de la stack cochée à la main (TK-115e). */
  pick: string | undefined;
  onPick: (value: string) => void;
}

/** Détail de la proposition choisie : lecture, ou correction à la main ; la révision par l'agent garde sa propre alerte. */
export function ReviewDetail(props: ReviewDetailProps) {
  const { proposal, item, onDecide, announce } = props;
  const pending = item.status === "pending";
  const shown = asRetained(proposal, props.pick);
  const correction = useProposalCorrection({ proposal: shown, pending, onDecide });
  const meta = reviewMetaOf(proposal);
  const decidable = pending || item.status === "accepted";
  const stack = {
    pick: props.pick,
    choice: decidable ? (
      <ReviewStackChoice proposal={proposal} pick={props.pick} onPick={props.onPick} />
    ) : null,
  };
  return (
    <ProposalDetail
      item={item}
      why={technicalWhyOf(proposal)}
      {...(meta ? { meta } : {})}
      onDecide={onDecide}
      {...(correction.start ? { onEdit: correction.start } : {})}
      {...(pending
        ? { onRevise: (instruction: string) => props.onRevise(proposal.id, instruction) }
        : {})}
      reviseBusy={props.reviseBusy}
    >
      {props.reviseError ? (
        <AiErrorNotice view={props.reviseError} remaining={null} onRetry={() => undefined} />
      ) : null}
      {correction.inPlace ? (
        <Editing
          proposal={proposal}
          announce={announce}
          onCancel={correction.cancel}
          onFinish={correction.accept}
        />
      ) : correction.domain ? (
        <DomainProposalContent proposal={proposal} stack={stack} />
      ) : (
        <Content proposal={proposal} />
      )}
      {correction.form ? (
        <ProposalFormSheet
          key={proposal.id}
          projectId={props.projectId}
          reference={refOf(proposal)}
          form={correction.form}
          onSave={correction.accept}
          onClose={correction.cancel}
        />
      ) : null}
    </ProposalDetail>
  );
}
