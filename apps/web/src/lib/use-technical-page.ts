"use client";

import type { SpecDeliverable } from "@koklo/contract";
import { useEffect, useRef } from "react";
import { regionText } from "./features-region.ts";
import { deriveFeaturesView } from "./features-view.ts";
import { orpc } from "./orpc.ts";
import { canReadRepos, canWriteTechnical } from "./roles.ts";
import { NFR_SAVED, OPERATION_SAVED } from "./technical-api-labels.ts";
import { technicalHeaderStateOf } from "./technical-header-state.ts";
import { CHOICE_SAVED, ENVIRONMENT_SAVED, stackSavedText } from "./technical-labels.ts";
import { technicalFormOf } from "./technical-tab.ts";
import { type FeatureWrite, useFeatureWrite } from "./use-feature-submit.ts";
import { useDeepLink } from "./use-features.ts";
import { useAnnouncements, useRepoCreated } from "./use-features-actions.ts";
import { useListFooter, useSearchBox } from "./use-features-list.ts";
import { usePendingResume } from "./use-pending-save.ts";
import { useProposalReview } from "./use-proposal-review.ts";
import { useProposals } from "./use-proposals.ts";
import { useSavedToast } from "./use-saved-toast.ts";
import { useSpecDeliverables } from "./use-spec-deliverables.ts";
import { useSavedSync, useSpecForm } from "./use-spec-form.ts";
import { type SpecSources, useSpecSources } from "./use-spec-sources.ts";
import { useStackBulk } from "./use-stack-bulk.ts";
import { useOperationTotal } from "./use-technical-api.ts";
import {
  useStackTotals,
  useTechnicalDocument,
  useTechnicalEnvironments,
  useTechnicalStack,
} from "./use-technical-data.ts";
import { type TechnicalUrlModel, useTechnicalUrl } from "./use-technical-url.ts";
import { useUnauthorizedRedirect } from "./use-unauthorized-redirect.ts";
import { useDeliverableValidation, useValidateDeliverable } from "./use-validate-model.ts";

type Head = NonNullable<SpecSources["headData"]>;
const LIST_KEYS = [
  () => orpc.spec.technical.key(),
  () => orpc.spec.item.key(),
  () => orpc.spec.document.key(),
] as const;
const LIST_SYNC = [() => orpc.spec.technical.key(), () => orpc.spec.document.key()] as const;
const SETTLED = ["todo", "pending", "revise", "validated"] as const;

/** Changements d'architecture d'un cahier « À revoir » (`staleTechnical`) ; vide sinon. */
export type TechnicalUpstream = NonNullable<SpecDeliverable["staleTechnical"]>;
const NO_UPSTREAM: TechnicalUpstream = { changes: [], items: [] };

/** Statut du livrable Technique (`spec.deliverables`), son ouverture et son impact amont. */
function useTechnicalStatus(projectId: string) {
  const data = useSpecDeliverables(projectId).data;
  const entry = data?.deliverables.find((item) => item.key === "technical");
  return {
    deliverable: SETTLED.find((value) => value === entry?.status),
    available: entry?.available,
    upstream: entry?.status === "revise" ? (entry.staleTechnical ?? NO_UPSTREAM) : NO_UPSTREAM,
  };
}

/** Opérations et exigences enregistrées : sans choix ni environnement, le cahier n'est pas « Prêt » pour autant. */
const otherEntries = (head: SpecSources["headData"]): number =>
  (head?.counts.endpoints ?? 0) + (head?.counts.nfr ?? 0);

/** Choix, environnements et état principal de l'écran (chargement, erreur, vide, liste). */
function useTechnicalView(projectId: string, url: TechnicalUrlModel, sources: SpecSources) {
  const { role, head, repos } = sources;
  const readable = sources.readable && canReadRepos(role);
  // La recherche de l'adresse appartient à l'onglet ouvert : seule la Stack filtre ses choix.
  const q = url.tab === "stack" ? url.q : undefined;
  const deepLink = useDeepLink(url.sel, q ?? "");
  const stack = useTechnicalStack({
    projectId,
    q,
    around: deepLink.around,
    enabled: readable,
  });
  const environments = useTechnicalEnvironments(projectId, readable);
  const dropAround = deepLink.drop;
  const { aroundMissing } = stack;
  // Un choix introuvable (lien périmé) : on repart de la première page.
  useEffect(() => {
    if (aroundMissing) dropAround();
  }, [aroundMissing, dropAround]);
  const stackFailed = stack.query.isError && !aroundMissing;
  const error = (stackFailed ? stack.query.error : null) ?? environments.error;
  const redirecting = useUnauthorizedRedirect(head.query.error ?? repos.error ?? error);
  const loaded = stack.query.data !== undefined && environments.data !== undefined;
  const view = deriveFeaturesView({
    valid: sources.valid,
    roleKnown: sources.roleKnown,
    role,
    redirecting,
    filtered: Boolean(q),
    head: head.query,
    repos,
    features: {
      data: loaded ? true : undefined,
      error,
      isError: stackFailed || environments.isError,
      itemCount:
        stack.items.length +
        (environments.data?.environments.length ?? 0) +
        (q ? 0 : otherEntries(sources.headData)),
      fetching: stack.query.isFetching || environments.isFetching,
    },
  });
  return { stack, environments, view };
}

const SAVED_TEXT = {
  stack: CHOICE_SAVED,
  environment: ENVIRONMENT_SAVED,
  operation: OPERATION_SAVED,
  nfr: NFR_SAVED,
} as const;

/** Ce que la région d'état dit quand une écriture s'achève : l'élément enregistré. */
function useSavedAnnouncement(write: FeatureWrite, announce: (text: string) => void) {
  const { saved } = write;
  useEffect(() => {
    if (!saved || saved.meta.kind === "delete") return;
    const { specId: id, count } = saved.meta;
    if (count) announce(stackSavedText(count));
    else if (id) announce(SAVED_TEXT[technicalFormOf(id, "stack")]);
  }, [saved, announce]);
}

/** Écriture : suivi du lot, formulaire ouvert par l'adresse, relecture après l'enregistrement, toast. */
function useTechnicalWriting(
  projectId: string,
  url: TechnicalUrlModel,
  sources: SpecSources,
  viewKind: string,
) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const write = useFeatureWrite({ projectId, filters: () => ({ q: url.q }) });
  usePendingResume(projectId, sources.role, write);
  const ready = sources.headData?.status === "ready";
  const form = useSpecForm(
    url,
    { role: sources.role, ready, viewKind, canWrite: canWriteTechnical },
    write,
  );
  const bulk = useStackBulk(projectId, write);
  useSavedSync(write, form.open || bulk.open, titleRef, LIST_SYNC);
  useSavedToast(write);
  return { titleRef, write, form, bulk };
}

/** Comptes de la tête ; les opérations viennent de leur liste, qui ignore les anciens points REST (B772). */
function countsOf(head: SpecSources["headData"], open: number, operations: number | undefined) {
  if (!head || operations === undefined) return undefined;
  const { stack, nfr, environments } = head.counts;
  return {
    choices: stack ?? 0,
    operations,
    requirements: nfr ?? 0,
    environments: environments ?? 0,
    open,
  };
}

/** Agent (lancement, relecture des propositions) et en-tête par état. */
function useTechnicalProposing(ctx: {
  projectId: string;
  url: TechnicalUrlModel;
  sources: SpecSources;
  viewKind: ReturnType<typeof useTechnicalView>["view"]["kind"];
}) {
  const { projectId, url, sources, viewKind } = ctx;
  const { role, headData } = sources;
  const propose = useProposals(
    projectId,
    url,
    { role, head: headData ?? null },
    { deliverable: "technical", canPropose: canWriteTechnical },
  );
  const review = useProposalReview(projectId, propose.reviewing, "technical");
  const status = useTechnicalStatus(projectId);
  const readable = canReadRepos(role) && sources.readable;
  const totals = useStackTotals(projectId, readable);
  const operations = useOperationTotal(projectId, readable);
  const validation = useDeliverableValidation(
    "technical",
    projectId,
    readable && (status.deliverable === "validated" || status.deliverable === "revise"),
  );
  const generating = propose.status.active && propose.status.counts.total === 0;
  const header = technicalHeaderStateOf({
    team: canReadRepos(role),
    canWrite: canWriteTechnical(role),
    agent: propose.enabled,
    reviewing: propose.reviewing,
    generating,
    pending: propose.status.counts.pending,
    viewKind,
    tab: url.tab,
    counts: totals.total === undefined ? undefined : countsOf(headData, totals.open, operations),
    deliverable: status.deliverable,
    validation,
    ...(status.available === undefined ? {} : { available: status.available }),
  });
  return { propose, review, header, generating, totals, validation, ...status };
}

/** « Trancher plusieurs choix » : pour qui peut choisir, hors relecture, avec au moins deux choix à trancher. */
const showsBulkEntry = (
  form: { canWrite: boolean },
  { propose, totals }: ReturnType<typeof useTechnicalProposing>,
): boolean => form.canWrite && !propose.reviewing && totals.open >= 2;

/** Tout ce que pilote la page Technique de l'équipe : données, adresse, annonces, relecture, formulaire, en-tête. */
export function useTechnicalPage(projectId: string) {
  const url = useTechnicalUrl();
  const sources = useSpecSources(projectId, LIST_KEYS);
  const { role, headData } = sources;
  const team = canReadRepos(role);
  const { stack, environments, view } = useTechnicalView(projectId, url, sources);
  const { announcement, announce } = useAnnouncements(view);
  const writing = useTechnicalWriting(projectId, url, sources, view.kind);
  useSavedAnnouncement(writing.write, announce);
  const proposing = useTechnicalProposing({ projectId, url, sources, viewKind: view.kind });
  const validate = useValidateDeliverable("technical", projectId, headData?.commitSha, announce);
  return {
    url,
    projectId,
    sources,
    view,
    role,
    team,
    head: (headData ?? null) as Head | null,
    stack,
    environments,
    document: useTechnicalDocument(projectId, sources.readable && team && url.tab === "document"),
    ...writing,
    ...proposing,
    bulk: { ...writing.bulk, visible: showsBulkEntry(writing.form, proposing) },
    validate,
    announce,
    announcement,
    statusText: regionText({ view, expired: sources.head.expired, noun: "du cahier technique" }),
    footer: useListFooter(stack, () => orpc.spec.technical.stack.key()),
    search: useSearchBox(url),
    repoCreated: useRepoCreated(announce),
    reopenDraft: () =>
      writing.form.specId ? writing.form.openEdit(writing.form.specId) : writing.form.openCreate(),
    expired: sources.head.expired,
    retryLoad: () => {
      if (headData === undefined) return void sources.head.query.refetch();
      void stack.query.refetch();
      void environments.refetch();
    },
    refresh: () => {
      sources.head.restart();
      void sources.head.query.refetch();
    },
  };
}

export type TechnicalPageModel = ReturnType<typeof useTechnicalPage>;
