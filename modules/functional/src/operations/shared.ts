import { slugOf } from "@koklo/domain";
import {
  Conflict,
  Invalid,
  type KitSpecVersion,
  NotFound,
  type OperationContext,
  z,
} from "@koklo/kit";
import { reviewOf } from "../domain/review.ts";
import {
  FEATURE_KIND,
  type Feature,
  GROUP_KIND,
  type Group,
  nextCriterionNumber,
} from "../domain/spec.ts";

const VERSION = /^v?\d+\.\d+\.\d+$/;
/** `0.2.0` or `v0.2.0`, given without the `v`. */
export const VersionNumber = z
  .string()
  .trim()
  .regex(VERSION, "A version number such as 0.2.0")
  .transform((value) => value.replace(/^v/, ""));

const line = (max: number) =>
  z
    .string()
    .max(max)
    // One line: what was pasted with line breaks is joined.
    .transform((value) => value.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim());

export const Title = line(200).pipe(z.string().min(1));
export const GroupTitle = line(120).pipe(z.string().min(1));
export const Summary = line(500);
export const CriterionText = line(1000).pipe(z.string().min(1));
export const Description = z.string().max(20_000);
export const GroupId = z.string().min(1).max(80);
export const FeatureId = z.string().min(1).max(16);
export const BaseVersion = z.number().int().min(1);

export const CriterionOut = z.object({ id: z.string(), text: z.string() });

export const FeatureOut = z.object({
  id: z.string(),
  group: z.string(),
  title: z.string(),
  summary: z.string(),
  description: z.string(),
  criteria: z.array(CriterionOut),
  /** The lowest number a new criterion may take. */
  nextCriterion: z.number().int(),
  /** The version it is planned for; null: "Later". */
  plannedFor: z.string().nullable(),
  /** The version it was added in. */
  addedIn: z.string().nullable(),
  /** The idea page it comes from, when known. */
  source: z.object({ page: z.string(), version: z.number().int() }).nullable(),
  /** Who proposed it, when nobody wrote it: `koklo`. */
  proposedBy: z.literal("koklo").nullable(),
  /** How a person reviewed Koklo's proposal (KO-502); null while to review, or for a feature a person wrote. */
  reviewed: z.enum(["accepted", "modified"]).nullable(),
  /** Why Koklo proposed it (KO-503); null for a feature a person wrote or a proposal made before Koklo gave reasons. */
  proposedWhy: z.string().nullable(),
  /** The element's version, to give back as `baseVersion`. */
  version: z.number().int(),
});
export type FeatureOut = z.infer<typeof FeatureOut>;

export const GroupOut = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  /** The element's version; null for a folder found in git with no group file. */
  version: z.number().int().nullable(),
});

/** Signed by the client, or with the Functional spec frozen for it (KO-407): its content does not change. */
export const isLocked = (version: Pick<KitSpecVersion, "signed" | "deliverables">): boolean =>
  version.signed || version.deliverables?.functional === "frozen";

/** The numbers of the versions nothing may be planned, changed or removed in. */
export const lockedNumbers = (versions: readonly KitSpecVersion[]): ReadonlySet<string> =>
  new Set(versions.filter(isLocked).map((version) => version.number));

/** Refuses a change to what the version `number` holds, saying why: signed (ADR 0003) or frozen (KO-407). */
export function refuseLocked(versions: readonly KitSpecVersion[], number: string | null): void {
  const version = versions.find((item) => item.number === number);
  if (!version || !isLocked(version)) return;
  if (version.signed) {
    throw new Invalid({ key: "functional.error.signed", message: "A signed feature stays" });
  }
  throw new Invalid({
    key: "functional.error.frozen",
    params: { version: version.number },
    message: `The Functional spec is frozen for v${version.number}`,
  });
}

/** Refuses to plan a feature into a version the Functional spec is set aside from (KO-407). */
export function refuseDismissed(versions: readonly KitSpecVersion[], number: string | null): void {
  const version = versions.find((item) => item.number === number);
  if (version?.deliverables?.functional !== "dismissed") return;
  throw new Invalid({
    key: "functional.error.dismissed",
    params: { version: version.number },
    message: `The Functional spec is set aside for v${version.number}`,
  });
}

const StoredGroup = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  position: z.number(),
});

const StoredFeature = z.object({
  id: z.string(),
  group: z.string(),
  title: z.string(),
  summary: z.string(),
  description: z.string(),
  criteria: z.array(CriterionOut),
  nextCriterion: z.number().optional(),
  addedIn: z.string().optional(),
  source: z.object({ page: z.string(), version: z.number() }).optional(),
  proposedBy: z.literal("koklo").optional(),
  toReview: z.literal(true).optional(),
  reviewed: z.enum(["accepted", "modified"]).optional(),
  proposedWhy: z.string().optional(),
});

export type StoredGroup = Group & { readonly version: number };
export type StoredFeature = Feature & {
  readonly version: number;
  readonly plannedFor: string | null;
};

/** A feature's state: `to_review` is what Koklo proposed and nobody kept yet (KO-405). */
export const stateOf = (
  feature: { readonly toReview?: boolean; readonly plannedFor: string | null },
  locked: ReadonlySet<string>,
): "to_review" | "written" | "frozen" =>
  locked.has(feature.plannedFor ?? "") ? "frozen" : feature.toReview ? "to_review" : "written";

const LOCK_TRIES = 100;
const LOCK_WAIT_MS = 30;

/**
 * One writer at a time on the shape of a project's Functional spec (folders, positions, which group holds what), until
 * the operation's transaction ends. These writes are short, so a taken lock is tried again for a few seconds.
 */
export async function lockSpec(
  ctx: Pick<OperationContext, "db">,
  projectId: string,
  /** What a caller outside the module says when the lock stays taken. */
  busy = "functional.error.busy",
): Promise<void> {
  for (let tries = 1; !(await ctx.db.tryLock(`functional-spec:${projectId}`)); tries += 1) {
    if (tries >= LOCK_TRIES) throw new Conflict({ key: busy });
    await new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_MS));
  }
}

/** The groups in their order. An element the module cannot read is left out. */
export async function storedGroups(ctx: Pick<OperationContext, "spec">): Promise<StoredGroup[]> {
  return (await ctx.spec.list(GROUP_KIND))
    .flatMap((item) => {
      const group = StoredGroup.safeParse(item.data);
      return group.success ? [{ ...group.data, version: item.version }] : [];
    })
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

export async function storedFeatures(
  ctx: Pick<OperationContext, "spec">,
): Promise<StoredFeature[]> {
  return (await ctx.spec.list(FEATURE_KIND)).flatMap((item) => {
    const feature = StoredFeature.safeParse(item.data);
    if (!feature.success) return [];
    const { addedIn, source, nextCriterion, proposedBy, toReview, reviewed, proposedWhy, ...rest } =
      feature.data;
    return [
      {
        ...rest,
        ...(nextCriterion === undefined ? {} : { nextCriterion }),
        ...(addedIn === undefined ? {} : { addedIn }),
        ...(source === undefined ? {} : { source }),
        ...(proposedBy === undefined ? {} : { proposedBy }),
        ...(toReview === undefined ? {} : { toReview }),
        ...(reviewed === undefined ? {} : { reviewed }),
        ...(proposedWhy === undefined ? {} : { proposedWhy }),
        version: item.version,
        plannedFor: item.plannedFor ?? null,
      },
    ];
  });
}

/** The group's folder, from its first title; a taken one, even by a deleted group, gets a number. */
export async function folderFor(
  ctx: Pick<OperationContext, "spec">,
  title: string,
): Promise<string> {
  const slug = slugOf(title, "group").slice(0, 60).replace(/-+$/, "") || "group";
  const taken = new Set(await ctx.spec.keys(GROUP_KIND));
  if (!taken.has(slug)) return slug;
  let number = 2;
  while (taken.has(`${slug}-${number}`)) number += 1;
  return `${slug}-${number}`;
}

export async function featureOf(
  ctx: Pick<OperationContext, "spec">,
  id: string,
): Promise<StoredFeature> {
  const found = (await storedFeatures(ctx)).find((feature) => feature.id === id);
  if (!found) throw new NotFound({ message: `No feature ${id} in this project` });
  return found;
}

export async function groupOf(ctx: OperationContext, id: string): Promise<StoredGroup> {
  const found = (await storedGroups(ctx)).find((group) => group.id === id);
  if (!found) throw new NotFound({ message: `No group ${id} in this project` });
  return found;
}

/** The element's data, without what is not part of it. */
export const dataOf = ({ version: _, plannedFor: __, ...data }: StoredFeature) => data;

export const featureOut = (feature: StoredFeature): FeatureOut => ({
  ...feature,
  criteria: [...feature.criteria],
  nextCriterion: nextCriterionNumber(feature.criteria, feature.nextCriterion),
  addedIn: feature.addedIn ?? null,
  source: feature.source ?? null,
  proposedBy: feature.proposedBy ?? null,
  reviewed: reviewOf(feature),
  proposedWhy: feature.proposedWhy ?? null,
});

/** A planned modification of a feature (ADR 0003, KO-604): its content as it will be from a later version on. */
export type StoredEvolution = Feature & {
  /** The version it is planned for (`0.2.0`). */
  readonly at: string;
  /** The evolution's revision, to give back as `baseVersion` when changing it. */
  readonly revision: number;
};

/** The planned modifications of the project's features, by number then version. */
export async function storedEvolutions(
  ctx: Pick<OperationContext, "spec">,
): Promise<StoredEvolution[]> {
  return (await ctx.spec.evolutions(FEATURE_KIND)).flatMap((item) => {
    const feature = StoredFeature.safeParse(item.data);
    return feature.success
      ? [{ ...(feature.data as Feature), at: item.version, revision: item.revision }]
      : [];
  });
}

/** Where a version stands among the project's versions; -1 for none. */
export const rankOf = (versions: readonly KitSpecVersion[], number: string | null): number =>
  versions.findIndex((item) => item.number === number);

/** A feature's planned modifications above its base, lowest version first. */
export function evolutionsOf(
  feature: StoredFeature,
  evolutions: readonly StoredEvolution[],
  versions: readonly KitSpecVersion[],
): StoredEvolution[] {
  const base = rankOf(versions, feature.plannedFor);
  return evolutions
    .filter((item) => item.id === feature.id && base !== -1 && rankOf(versions, item.at) > base)
    .sort((a, b) => rankOf(versions, a.at) - rankOf(versions, b.at));
}

/**
 * A feature in its state at a version (`resolveVersion` of ADR 0003): the modification planned for the highest version
 * not above it, else its base. `revision` is that modification's, 0 when none is planned for that very version.
 */
export function featureAt(
  feature: StoredFeature,
  evolutions: readonly StoredEvolution[],
  versions: readonly KitSpecVersion[],
  number: string,
): { feature: StoredFeature; evolvedIn: string | null; revision: number } {
  const rank = rankOf(versions, number);
  const applied = evolutionsOf(feature, evolutions, versions)
    .filter((item) => rankOf(versions, item.at) <= rank)
    .at(-1);
  if (!applied) return { feature, evolvedIn: null, revision: 0 };
  const { at, revision, ...data } = applied;
  return {
    // The modification's content; where the feature is planned and its group stay the base's.
    feature: {
      ...data,
      group: feature.group,
      version: feature.version,
      plannedFor: feature.plannedFor,
    },
    evolvedIn: at,
    revision: at === number ? revision : 0,
  };
}

/**
 * What a planned modification changes, in one line: its new title, else its new summary, else the first criterion it
 * adds or rewrites, else its description; empty when it changes none of them.
 */
export function changeLineOf(
  before: Pick<Feature, "title" | "summary" | "description" | "criteria">,
  after: Pick<Feature, "title" | "summary" | "description" | "criteria">,
): string {
  if (after.title !== before.title) return after.title;
  if (after.summary !== before.summary && after.summary !== "") return after.summary;
  const changed = after.criteria.find(
    (criterion) =>
      before.criteria.find((item) => item.id === criterion.id)?.text !== criterion.text,
  );
  if (changed) return changed.text;
  return after.description !== before.description ? after.description : "";
}
