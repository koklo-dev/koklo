import type { KitSpecVersion, OperationContext, RowOf } from "@koklo/kit";
import { functionalFeatureValidations, functionalValidations } from "../db/tables.ts";
import { type ChangeState, changeTextOf, fingerprintOf } from "../domain/changes.ts";
import { diffFeatures, type Requested } from "../domain/diff.ts";
import { byNumber, type Feature } from "../domain/spec.ts";
import type { ChangeRequest } from "./changes.ts";
import { requestedIn } from "./diff.ts";
import { rankOf, type StoredGroup, storedGroups, versionContents } from "./shared.ts";
import { projectOf } from "./validation-store.ts";

/**
 * Where the client's validation of a version stands (KO-507, KO-608, ADR 0003): its groups, each feature in its state
 * there with the fingerprint her validation is bound to and what validates it, and, for a version handed to her after a
 * signed one, what changes from the version before it.
 */

export type GroupValidation = RowOf<typeof functionalValidations>;
export type FeatureValidation = RowOf<typeof functionalFeatureValidations>;

/**
 * The validations tables across the spaces of the organization. The client side reads and writes rows of the project's
 * space, which her own spaces do not include: every query names the organization and the project of the call (checked
 * by the platform before `run`).
 */
export const validationsOf = (ctx: OperationContext) => ctx.db.unscoped();

/** What validates a feature in the version: when, and by whom (a person's id; null for a former member). */
export interface Proof {
  readonly at: string;
  readonly by: string | null;
}

export interface FeatureState {
  /** The feature as the version holds it. */
  readonly feature: Feature;
  /** Its place in its group, from 0, as she reads it. */
  readonly position: number;
  readonly fingerprint: string;
  /** Her validation that holds for this content: in this version, or carried over from an earlier one; null when none. */
  readonly proof: Proof | null;
}

export interface GroupState {
  readonly group: StoredGroup;
  readonly features: readonly FeatureState[];
  /** The group's own validation in this version (KO-507); null when none. */
  readonly row: GroupValidation | null;
  /** The group is validated: by its own validation in this version, or every feature of it is. */
  readonly validated: Proof | null;
}

export interface ChangeCard {
  readonly kind: "new" | "modified";
  readonly group: StoredGroup;
  readonly feature: FeatureState;
  /** The feature as the version before held it; null for a new one. */
  readonly before: Feature | null;
  /** No feature of the group was in the version before. */
  readonly newGroup: boolean;
  /** She asked for it: an answer to her request planned it in this version (KO-607). */
  readonly requested: Requested | null;
  readonly state: ChangeState;
}

export interface ClientState {
  readonly version: KitSpecVersion;
  readonly groups: readonly GroupState[];
  /** The version just before hers, when a signed version comes before hers (KO-608); null otherwise. */
  readonly previous: KitSpecVersion | null;
  /** What changes from `previous` to her version, as she reads it; empty without `previous`. */
  readonly changes: readonly ChangeCard[];
}

const latest = (proofs: readonly Proof[]): Proof | null =>
  proofs.reduce<Proof | null>((last, proof) => (last && last.at >= proof.at ? last : proof), null);

/** The fingerprint of each feature of a content, by number. */
async function fingerprints(content: readonly Feature[]): Promise<ReadonlyMap<string, string>> {
  return new Map(
    await Promise.all(
      content.map(async (feature) => [feature.id, await fingerprintOf(feature)] as const),
    ),
  );
}

const proofOf = (row: GroupValidation | FeatureValidation): Proof => ({
  at: row.createdAt.toISOString(),
  by: row.userId ?? null,
});

/**
 * What validates each feature of her version (`printed`: their fingerprints there), from what was validated or signed
 * in the versions below it and in it: the signature of a lower version that holds it unchanged, her validation of its
 * group in a lower version that holds it unchanged, her validation of the feature with the same fingerprint.
 */
async function proofsOf(
  version: KitSpecVersion,
  below: readonly KitSpecVersion[],
  contentOf: (number: string) => Feature[],
  printed: ReadonlyMap<string, string>,
  rows: {
    readonly groups: readonly GroupValidation[];
    readonly features: readonly FeatureValidation[];
  },
): Promise<ReadonlyMap<string, Proof[]>> {
  const proofs = new Map<string, Proof[]>();
  const add = (id: string, proof: Proof) => proofs.set(id, [...(proofs.get(id) ?? []), proof]);
  for (const lower of below) {
    const content = contentOf(lower.number);
    const printedThere = await fingerprints(content);
    // The features of the lower version whose content her version holds unchanged, and their group there.
    const same = content.filter(
      (feature) => printedThere.get(feature.id) === printed.get(feature.id),
    );
    if (lower.signed) {
      // Her signature validates the whole version she signed (KO-605).
      const signature = { at: lower.signature?.at ?? "", by: lower.signature?.by ?? null };
      for (const feature of same) add(feature.id, signature);
    }
    for (const row of rows.groups.filter((item) => item.version === lower.number)) {
      for (const feature of same.filter((item) => item.group === row.groupId)) {
        add(feature.id, proofOf(row));
      }
    }
  }
  const known = new Set([...below.map((item) => item.number), version.number]);
  for (const row of rows.features) {
    if (known.has(row.version) && printed.get(row.featureId) === row.fingerprint) {
      add(row.featureId, proofOf(row));
    }
  }
  return proofs;
}

/** The groups of her version holding a feature, each validated by its own validation there or by all its features. */
function groupStatesOf(
  groups: readonly StoredGroup[],
  mine: readonly Feature[],
  own: readonly GroupValidation[],
  printed: ReadonlyMap<string, string>,
  proofs: ReadonlyMap<string, Proof[]>,
): GroupState[] {
  return groups.flatMap((group) => {
    const features = mine.filter((feature) => feature.group === group.id);
    if (features.length === 0) return [];
    const row = own.find((item) => item.groupId === group.id) ?? null;
    const groupProof = row ? proofOf(row) : null;
    const items = features.map((feature, position) => ({
      feature,
      position,
      fingerprint: printed.get(feature.id) ?? "",
      proof: groupProof ?? latest(proofs.get(feature.id) ?? []),
    }));
    const validated =
      groupProof ??
      (items.every((item) => item.proof !== null)
        ? latest(items.flatMap((item) => (item.proof ? [item.proof] : [])))
        : null);
    return [{ group, features: items, row, validated }];
  });
}

/** The cards of what changes from `before` to her version (`mine`): new and modified features, as `diffFeatures` sees. */
function changesOf(
  before: readonly Feature[],
  mine: readonly Feature[],
  states: readonly GroupState[],
  options: {
    readonly groups: readonly StoredGroup[];
    readonly requested: ReadonlyMap<string, Requested>;
    readonly requests: readonly ChangeRequest[];
  },
): ChangeCard[] {
  const { groups, requested, requests } = options;
  const groupsBefore = new Set(before.map((feature) => feature.group));
  const rankOfGroup = new Map(groups.map((group, index) => [group.id, index]));
  const diff = diffFeatures(before, mine, {
    groupTitle: (id) => groups.find((group) => group.id === id)?.title ?? id,
    groupRank: (id) => rankOfGroup.get(id) ?? groups.length,
    requested,
    open: () => ({ app: "functional", path: "/" }),
  });
  const wasById = new Map(before.map((feature) => [feature.id, feature]));
  return diff.flatMap((change): ChangeCard[] => {
    if (change.change === "retired") return [];
    const state = states.find((item) => item.group.id === change.part.id);
    const feature = state?.features.find((item) => item.feature.id === change.id);
    if (!state || !feature) return [];
    const asked = requests.some((row) => row.featureId === change.id);
    return [
      {
        kind: change.change,
        group: state.group,
        feature,
        before: wasById.get(change.id) ?? null,
        newGroup: !groupsBefore.has(state.group.id),
        requested: change.requested,
        state: feature.proof ? "validated" : asked ? "change_requested" : "to_validate",
      },
    ];
  });
}

/**
 * The groups of `version`, with where her validation stands. A group holds the features of the version's content (the
 * features planned for it or a lower version, each in its state there; a signed version as she signed it). A feature is
 * validated when a validation holds for its content in this version: her validation of the feature (KO-608) or of its
 * group, in this version or an earlier one, while its content has not changed since; or the signature of an earlier
 * version that holds it unchanged. `requests` are the change requests of the version, for the state of each change.
 */
export async function clientStateOf(
  ctx: OperationContext,
  version: KitSpecVersion,
  versions: readonly KitSpecVersion[],
  requests: readonly ChangeRequest[] = [],
): Promise<ClientState> {
  const where = projectOf(ctx);
  const rank = rankOf(versions, version.number);
  const below = rank === -1 ? [] : versions.slice(0, rank);
  const [contentOf, groups, groupRows, featureRows] = await Promise.all([
    versionContents(ctx, versions),
    storedGroups(ctx),
    validationsOf(ctx).select(functionalValidations, {
      where,
      orderBy: [{ column: "createdAt", direction: "asc" }],
    }),
    validationsOf(ctx).select(functionalFeatureValidations, {
      where,
      orderBy: [{ column: "createdAt", direction: "asc" }],
    }),
  ]);
  const mine = contentOf(version.number).sort(byNumber);
  const printed = await fingerprints(mine);
  const proofs = await proofsOf(version, below, contentOf, printed, {
    groups: groupRows,
    features: featureRows,
  });
  const own = groupRows.filter((row) => row.version === version.number);
  const states = groupStatesOf(groups, mine, own, printed, proofs);
  const previous = below.some((item) => item.signed) ? (below.at(-1) ?? null) : null;
  if (!previous) return { version, groups: states, previous: null, changes: [] };
  const changes = changesOf(contentOf(previous.number), mine, states, {
    groups,
    requested: await requestedIn(ctx, version.number),
    requests,
  });
  return { version, groups: states, previous, changes };
}

/** The sentence of a change card in her words (`changeTextOf`). */
export const cardText = (card: ChangeCard) => changeTextOf(card.before, card.feature.feature);
