import { Conflict, defineOperation, type OperationContext, z } from "@koklo/kit";
import { FEATURE_KIND, GROUP_KIND } from "../domain/spec.ts";
import { message } from "../messages.ts";
import {
  BaseVersion,
  folderFor,
  GroupId,
  GroupOut,
  GroupTitle,
  groupOf,
  isLocked,
  lockSpec,
  refuseLocked,
  type StoredFeature,
  Summary,
  storedFeatures,
  storedGroups,
} from "./shared.ts";

/** Refuses when the group holds a feature of a signed or frozen version; else gives its features. */
async function refuseHeld(ctx: OperationContext, groupId: string): Promise<StoredFeature[]> {
  const [versions, all] = await Promise.all([ctx.spec.versions(), storedFeatures(ctx)]);
  const own = all.filter((feature) => feature.group === groupId);
  for (const feature of own) refuseLocked(versions, feature.plannedFor);
  return own;
}

export const createGroup = defineOperation({
  id: "functional.createGroup",
  summary:
    "Creates a group of features in the Functional spec (a title and an optional one-line description).",
  permission: "functional.write",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    title: GroupTitle,
    description: Summary.default(""),
  }),
  output: z.object({ group: GroupOut }),
  async run({ input, ctx }) {
    // Taken before reading: two groups created at once get different folders and positions.
    await lockSpec(ctx, input.projectId);
    // With every version signed or frozen there is nothing a new group could hold.
    const versions = await ctx.spec.versions();
    if (versions.length > 0 && versions.every(isLocked)) {
      refuseLocked(versions, versions.find((item) => item.current)?.number ?? null);
    }
    const groups = await storedGroups(ctx);
    const data = {
      id: await folderFor(ctx, input.title),
      title: input.title,
      description: input.description,
      position: groups.reduce((max, group) => Math.max(max, group.position), 0) + 1,
    };
    const { version } = await ctx.spec.write({ op: "create", kind: GROUP_KIND, data });
    return { group: { id: data.id, title: data.title, description: data.description, version } };
  },
  log: ({ output }) => message("functional.log.groupCreated", { group: output.group.title }),
});

export const updateGroup = defineOperation({
  id: "functional.updateGroup",
  summary:
    "Changes a group's title or description. baseVersion is the group's version you read: a newer one refuses the change.",
  permission: "functional.write",
  effect: "write",
  input: z.object({
    projectId: z.uuid(),
    group: GroupId,
    baseVersion: BaseVersion,
    title: GroupTitle.optional(),
    description: Summary.optional(),
  }),
  output: z.object({ group: GroupOut, changed: z.boolean() }),
  async run({ input, ctx }) {
    await lockSpec(ctx, input.projectId);
    const current = await groupOf(ctx, input.group);
    const title = input.title ?? current.title;
    const description = input.description ?? current.description;
    const out = (version: number) => ({ id: current.id, title, description, version });
    if (title === current.title && description === current.description) {
      return { group: out(current.version), changed: false };
    }
    // A group is part of the spec of every version it holds a feature of.
    await refuseHeld(ctx, current.id);
    const { version } = await ctx.spec.write({
      op: "update",
      kind: GROUP_KIND,
      key: current.id,
      baseVersion: input.baseVersion,
      data: { id: current.id, title, description, position: current.position },
    });
    return { group: out(version), changed: true };
  },
  log: ({ output }) =>
    output.changed ? message("functional.log.groupSaved", { group: output.group.title }) : null,
  logWindowMinutes: 10,
});

export const deleteGroup = defineOperation({
  id: "functional.deleteGroup",
  summary:
    "Deletes a group and every feature in it (move a feature first to keep it). baseVersion is the group's version you read.",
  permission: "functional.write",
  effect: "write",
  input: z.object({ projectId: z.uuid(), group: GroupId, baseVersion: BaseVersion }),
  output: z.object({ title: z.string(), features: z.number().int() }),
  async run({ input, ctx }) {
    // No feature can be created or moved into the group while it is being deleted.
    await lockSpec(ctx, input.projectId);
    const group = await groupOf(ctx, input.group);
    if (group.version !== input.baseVersion) {
      throw new Conflict({
        key: "kit.error.editedMeanwhile",
        params: { version: group.version },
      });
    }
    const own = await refuseHeld(ctx, group.id);
    for (const feature of own) {
      await ctx.spec.write({
        op: "delete",
        kind: FEATURE_KIND,
        key: feature.id,
        baseVersion: feature.version,
      });
    }
    await ctx.spec.write({
      op: "delete",
      kind: GROUP_KIND,
      key: group.id,
      baseVersion: input.baseVersion,
    });
    return { title: group.title, features: own.length };
  },
  log: ({ output }) =>
    message("functional.log.groupDeleted", { group: output.title, count: output.features }),
});
