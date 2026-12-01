import { ComparisonTable, EntityChip, type EntityKind, ProposalDetailSection } from "@koklo/ui";
import type { ReactNode } from "react";
import type { ProposalOutput } from "../lib/proposal-types.ts";
import { columnOf } from "../lib/stack-column.ts";
import { LEAVE_OPEN, retainedOf } from "../lib/stack-review.ts";
import { verificationText } from "../lib/technical-api-labels.ts";
import {
  type DATA_LABELS,
  type DEPLOYMENT_LABELS,
  environmentRowsOf,
} from "../lib/technical-labels.ts";
import { ProposedSectionText } from "./architecture-review-content.tsx";
import { Block, type Content, records, strings, text } from "./proposal-content-parts.tsx";
import { StackGroups } from "./technical-stack-fiche.tsx";

/**
 * Contenu en lecture d'une proposition du cahier technique (maquette 14 l.737-741) : nœuds texte seulement (sortie du
 * modèle : jamais de lien, de balise ni d'image).
 */
const KIND_OF: ReadonlyArray<[prefix: string, kind: EntityKind]> = [
  ["C-", "component"],
  ["ADR-", "decision"],
  ["NFR-", "nfr"],
  ["R-", "rule"],
  ["F-", "feature"],
];

function Links({ ids }: { ids: string[] }) {
  if (ids.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {ids.map((id) => (
        <EntityChip
          key={id}
          id={id}
          kind={KIND_OF.find(([prefix]) => id.startsWith(prefix))?.[1] ?? "component"}
        />
      ))}
    </div>
  );
}

export interface StackReview {
  /** Option cochée à la main, s'il y en a une. */
  pick: string | undefined;
  /** « Option retenue », posée sous le tableau ; absente d'une proposition qui ne se décide plus. */
  choice: ReactNode;
}

/**
 * Colonne mise en avant : l'option retenue, « Choisi » quand elle s'écarte de la recommandée ; sans option retenue, la
 * recommandée.
 */
function highlightOf(proposal: ProposalOutput, options: string[], pick: string | undefined) {
  const recommended = text(proposal.content.recommended);
  const retained = retainedOf(proposal, pick);
  const wanted = retained === LEAVE_OPEN ? recommended : retained;
  const option = columnOf(options, wanted);
  if (!option) return undefined;
  return { option, tag: wanted === recommended ? ("Recommandé" as const) : ("Choisi" as const) };
}

/**
 * Un choix proposé se compare puis se décide (TK-115g) : tableau de la fiche, « Option retenue », « En clair » (lu par le
 * client) et les éléments liés.
 */
function StackContent({ proposal, review }: { proposal: ProposalOutput; review?: StackReview }) {
  const { content } = proposal;
  const options = strings(content.options);
  const criteria = records(content.criteria).map((criterion) => ({
    label: text(criterion.label),
    values: strings(criterion.values),
    estimate: criterion.estimate === true,
  }));
  return (
    <>
      <ProposalDetailSection title="Options comparées" variant="label">
        <ComparisonTable
          options={options}
          criteria={criteria}
          highlight={highlightOf(proposal, options, review?.pick)}
        />
      </ProposalDetailSection>
      {review?.choice}
      <Block title="En clair" value={text(content.plain)} />
      <StackGroups
        choice={{
          components: strings(content.components),
          requirements: strings(content.requirements),
          decisions: strings(content.decisions),
        }}
      />
    </>
  );
}

function OperationContent({ content }: { content: Content }) {
  const input = records(content.input).map((row) =>
    [text(row.field), text(row.type), text(row.constraint)].filter(Boolean).join(" : "),
  );
  const errors = records(content.errors).map((row) => `${text(row.code)} : ${text(row.when)}`);
  return (
    <>
      <Block title="Résumé" value={text(content.summary)} />
      <Block title="Entrée" value={input.join("\n")} />
      <Block title="Erreurs" value={errors.join("\n")} />
      <Links ids={[...strings(content.rules), ...strings(content.features)]} />
    </>
  );
}

function RequirementContent({ content }: { content: Content }) {
  const verification = verificationText(
    text(content.verification),
    text(content.verificationDetail),
  );
  return (
    <>
      <Block title="Cible" value={text(content.target)} />
      <Block title="Énoncé" value={text(content.statement)} />
      <Block title="Vérification" value={verification} />
      <Links ids={strings(content.links)} />
    </>
  );
}

/** Une rubrique par ligne, dans l'ordre du tableau des environnements ; variables et intégrations ensuite. */
function EnvironmentContent({ content }: { content: Content }) {
  const environment = {
    ...content,
    data: text(content.data) as keyof typeof DATA_LABELS,
    deployment: text(content.deployment) as keyof typeof DEPLOYMENT_LABELS,
    extras: records(content.extras).map((e) => ({ label: text(e.label), value: text(e.value) })),
  };
  const rows = environmentRowsOf([environment as never]);
  const variables = records(content.variables).map((v) => `${text(v.name)} : ${text(v.usage)}`);
  const integrations = records(content.integrations).map(
    (item) => `${text(item.service)} : ${text(item.usage)}`,
  );
  return (
    <>
      {rows.map((row) => (
        <Block key={row.label} title={row.label} value={text(row.values[0])} />
      ))}
      <Block title="Variables et secrets" value={variables.join("\n")} />
      <Block title="Intégrations externes" value={integrations.join("\n")} />
    </>
  );
}

const CONTENT: Record<string, (props: { content: Content }) => ReactNode> = {
  op: OperationContent,
  nfr: RequirementContent,
  env: EnvironmentContent,
};

/** Contenu en lecture d'une proposition `stack`, `op`, `nfr`, `env` ou d'une section du document technique. */
export function TechnicalProposalContent({
  proposal,
  review,
}: {
  proposal: ProposalOutput;
  review?: StackReview | undefined;
}) {
  if (proposal.kind === "stack") {
    return <StackContent proposal={proposal} {...(review ? { review } : {})} />;
  }
  const Content = CONTENT[proposal.kind];
  if (!Content) return <ProposedSectionText markdown={proposal.content.markdown} />;
  return <Content content={proposal.content} />;
}
