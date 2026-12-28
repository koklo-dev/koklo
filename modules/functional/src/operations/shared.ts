import { slugOf } from "@koklo/domain";
import { Conflict, NotFound, type OperationContext, z } from "@koklo/kit";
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

/** The numbers of the signed versions: what is planned for one is frozen. */
export const signedNumbers = (
  versions: readonly { readonly number: string; readonly signed: boolean }[],
): ReadonlySet<string> =>
  new Set(versions.filter((version) => version.signed).map((version) => version.number));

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
});

export type StoredGroup = Group & { readonly version: number };
export type StoredFeature = Feature & {
  readonly version: number;
  readonly plannedFor: string | null;
};

/** A feature's state: `to_review` is what Koklo proposed and nobody kept yet (KO-405). */
export const stateOf = (
  feature: { readonly toReview?: boolean; readonly plannedFor: string | null },
  signed: ReadonlySet<string>,
): "to_review" | "written" | "frozen" =>
  signed.has(feature.plannedFor ?? "") ? "frozen" : feature.toReview ? "to_review" : "written";

const LOCK_TRIES = 100;
const LOCK_WAIT_MS = 30;

/**
 * One writer at a time on the shape of a project's Functional spec (folders, positions, which group holds what), until
 * the operation's transaction ends. These writes are short, so a taken lock is tried again for a few seconds.
 */
export async function lockSpec(
  ctx: Pick<OperationContext, "db">,
  projectId: string,
): Promise<void> {
  for (let tries = 1; !(await ctx.db.tryLock(`functional-spec:${projectId}`)); tries += 1) {
    if (tries >= LOCK_TRIES) throw new Conflict({ key: "functional.error.busy" });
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
    const { addedIn, source, nextCriterion, proposedBy, toReview, ...rest } = feature.data;
    return [
      {
        ...rest,
        ...(nextCriterion === undefined ? {} : { nextCriterion }),
        ...(addedIn === undefined ? {} : { addedIn }),
        ...(source === undefined ? {} : { source }),
        ...(proposedBy === undefined ? {} : { proposedBy }),
        ...(toReview === undefined ? {} : { toReview }),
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
});
