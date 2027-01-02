import { defineOperation, z } from "@koklo/kit";
import { VersionNumber } from "./shared.ts";
import { versionGroups } from "./validation-store.ts";

const SignedFeature = z.object({
  /** `F-011`: how another module ties its own data to the feature (the Tickets carry it). */
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  /** Its acceptance criteria's texts, in order ("Ce qui doit marcher"). */
  criteria: z.array(z.string()),
});

export const SignedSpecOut = z.object({
  /** The version read (`0.1.0`); null when the project has no such version or the client has not signed it. */
  version: z.string().nullable(),
  groups: z.array(
    z.object({
      /** The group's folder (`reservation`), as `functional.clientSpec` and `functional.requestChange` name it. */
      id: z.string(),
      title: z.string(),
      description: z.string(),
      features: z.array(SignedFeature),
    }),
  ),
});
export type SignedSpecRead = z.infer<typeof SignedSpecOut>;

export const signedSpec = defineOperation({
  id: "functional.signedSpec",
  summary:
    "The Functional spec of a version the client signed (`version`, such as 0.1.0), exactly as she signed it (KO-605): its groups in order (folder, title, description), each with its features in order (number, title, summary, acceptance criteria's texts), Koklo's proposals still to review left out. For the module that follows the version's construction (the Tickets' `Avancement` of the client, KO-912, says which features are ready): the client reads it too, since she signed it. Empty (version null) for a version the project does not have or that is not signed.",
  permission: "functional.read",
  effect: "read",
  input: z.object({ projectId: z.uuid(), version: VersionNumber }),
  output: SignedSpecOut,
  async run({ input, ctx }) {
    const versions = await ctx.spec.versions();
    const version = versions.find((item) => item.number === input.version);
    if (!version?.signed) return { version: null, groups: [] };
    const groups = await versionGroups(ctx, version.number);
    return {
      version: version.number,
      groups: groups.flatMap(({ group, features }) => {
        const kept = features.filter((feature) => !feature.toReview);
        return kept.length === 0
          ? []
          : [
              {
                id: group.id,
                title: group.title,
                description: group.description,
                features: kept.map((feature) => ({
                  id: feature.id,
                  title: feature.title,
                  summary: feature.summary,
                  criteria: feature.criteria.map((criterion) => criterion.text),
                })),
              },
            ];
      }),
    };
  },
});
