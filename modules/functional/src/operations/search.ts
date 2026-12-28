import { defineSearch, type OperationContext, searchInput, searchOutput, z } from "@koklo/kit";
import { byNumber, matches } from "../domain/spec.ts";
import { FeatureState, PAGE_SIZE, worksOnIt } from "./read.ts";
import { signedNumbers, stateOf, storedFeatures, storedGroups } from "./shared.ts";

/** A feature found, as a line of the results page. */
const FoundFeature = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  group: z.string(),
  groupTitle: z.string(),
  plannedFor: z.string().nullable(),
  state: FeatureState,
});

/**
 * `functional.search` (KO-406): the module's search ⌘K (`items`), and the results page of the window (`features`, ten
 * a page, with totals). Every version is searched, whatever "Planned for" shows.
 */
export const searchFeatures = defineSearch({
  module: "functional",
  permission: "functional.read",
  summary:
    "Finds features of the Functional spec by words in their number (such as F-001), title, summary or acceptance criteria, case and accents aside, in every version. `features` lists them with their group, planned version and state, ten a page (`page`); `total` and `groupCount` count every match.",
  input: searchInput.extend({ page: z.number().int().min(1).optional() }),
  output: searchOutput.extend({
    features: z.array(FoundFeature),
    total: z.number().int(),
    /** How many groups hold a match. */
    groupCount: z.number().int(),
    /** The page given back: the last one when the page asked for is past it. */
    page: z.number().int(),
    pageSize: z.number().int(),
  }),
  async run({ input, ctx }) {
    const all = input.projectId && (await worksOnIt(ctx)) ? await read(ctx) : null;
    const found = all?.features.filter((feature) => matches(feature, input.query)).sort(byNumber);
    const total = found?.length ?? 0;
    const page = Math.min(input.page ?? 1, Math.max(1, Math.ceil(total / PAGE_SIZE)));
    const titleOf = (id: string) => all?.groups.find((group) => group.id === id)?.title ?? id;
    return {
      items: (found ?? []).slice(0, input.limit).map((feature) => ({
        id: feature.id,
        title: feature.title,
        detail: {
          key: "functional.search.where",
          params: { number: feature.id, group: titleOf(feature.group) },
        },
        app: "functional",
        path: `/feature/${encodeURIComponent(feature.id)}`,
      })),
      features: (found ?? []).slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((feature) => ({
        id: feature.id,
        title: feature.title,
        summary: feature.summary,
        group: feature.group,
        groupTitle: titleOf(feature.group),
        plannedFor: feature.plannedFor,
        state: stateOf(feature, all?.signed ?? new Set()),
      })),
      total,
      groupCount: new Set((found ?? []).map((feature) => feature.group)).size,
      page,
      pageSize: PAGE_SIZE,
    };
  },
});

async function read(ctx: OperationContext) {
  const [versions, groups, features] = await Promise.all([
    ctx.spec.versions(),
    storedGroups(ctx),
    storedFeatures(ctx),
  ]);
  return { groups, features, signed: signedNumbers(versions) };
}
