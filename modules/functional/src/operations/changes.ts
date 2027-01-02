import {
  type ClientChange,
  type ClientChanges,
  Conflict,
  clientChangeAnswerInput,
  clientChangesInput,
  clientChangesOutput,
  defineOperation,
  Forbidden,
  Invalid,
  type KitSpecVersion,
  MAX_CLIENT_CHANGE_LENGTH,
  NotFound,
  type OperationContext,
  type RowOf,
  z,
} from "@koklo/kit";
import { functionalChangeRequests } from "../db/tables.ts";
import { cleanChangeText, clientVersionOf, titleOfRequest, validating } from "../domain/client.ts";
import { FEATURE_KIND, nextFeatureId } from "../domain/spec.ts";
import { message } from "../messages.ts";
import { clientGroupRoute } from "../ui/client/address.ts";
import { clientStateOf } from "./client-state.ts";
import { worksOnIt } from "./read.ts";
import {
  dataOf,
  featureAt,
  featureOf,
  GroupId,
  groupOf,
  lockSpec,
  rankOf,
  refuseDismissed,
  refuseLocked,
  storedHistory,
} from "./shared.ts";
import { projectOf, versionGroups, versionNamed } from "./validation-store.ts";

export type ChangeRequest = RowOf<typeof functionalChangeRequests>;

/**
 * The change requests across the spaces of the organization: like the validations, the client side reaches rows of the
 * project's space, so every query names the organization and the project of the call (checked before `run`).
 */
export const requestsOf = (ctx: OperationContext) => ctx.db.unscoped();

/** The requests of a version, oldest first. */
export async function requestsFor(
  ctx: OperationContext,
  version: string,
): Promise<ChangeRequest[]> {
  const rows = await requestsOf(ctx).select(functionalChangeRequests, {
    where: { ...projectOf(ctx), version },
    orderBy: [{ column: "createdAt", direction: "asc" }],
  });
  return [...rows].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
  );
}

/** The people named by a list of requests, asked once. */
export function peopleOf(rows: readonly ChangeRequest[]): string[] {
  return [
    ...new Set(
      rows.flatMap((row) => [
        ...(row.userId ? [row.userId] : []),
        ...(row.answeredByUserId ? [row.answeredByUserId] : []),
      ]),
    ),
  ];
}

/** A request as both sides read it: names only, never an id of a person, a feature number or an address. */
export function changeView(
  row: ChangeRequest,
  groupTitle: string,
  names: ReadonlyMap<string, string>,
  caller: string | null,
): ClientChange {
  return {
    id: row.id,
    part: { id: row.groupId, title: groupTitle },
    item: row.featureTitle ?? null,
    text: row.text,
    at: row.createdAt.toISOString(),
    author: (row.userId && names.get(row.userId)) || null,
    mine: row.userId !== null && row.userId === caller,
    answer:
      row.answer && row.answeredAt
        ? {
            text: row.answer,
            at: row.answeredAt.toISOString(),
            by: (row.answeredByUserId && names.get(row.answeredByUserId)) || null,
          }
        : null,
    plannedIn: row.plannedVersion ?? null,
  };
}

const callerOf = (ctx: OperationContext) => (ctx.actor.kind === "system" ? null : ctx.actor.userId);

/** Plain text of a few paragraphs, cleaned as it is read: the card that asks for a click shows what is sent. */
const ChangeText = z.string().max(MAX_CLIENT_CHANGE_LENGTH).transform(cleanChangeText);

function textOf(raw: string): string {
  const text = cleanChangeText(raw);
  if (text === "") {
    throw new Invalid({ key: "functional.error.changeEmpty", message: "The request is empty" });
  }
  return text;
}

export const requestChange = defineOperation({
  id: "functional.requestChange",
  summary:
    "The client asks the team for a change on one group of the Functional spec of the version handed to her, or on one of its features (`feature`: its place in the group as she reads it, 1 for the first), in her own words (plain text up to 2000 characters). The group then reads `change_requested` for her until she validates it. Recorded for the version, logged, and the team is told in their bell; they answer from the Versions page (functional.answerChange). Only the client side asks, in her own name: nobody of the agency, and no agent of an agency member, can ask for her. Once she signed the version (while it is built, from her `Avancement`, KO-912), a request is still recorded on it, for the team to plan in a later version (functional.answerChange with `planIn`), whatever she validated. Refused while no version waits for her validation and none she signed is hers, for a group the version does not hold or (before the signature) already validated, and while an earlier request on the group waits for its answer.",
  permission: "functional.comment",
  // It tells the team: from an agent, a person confirms it first.
  effect: "irreversible",
  input: z.object({
    projectId: z.uuid(),
    group: GroupId,
    feature: z.number().int().min(1).max(1000).optional(),
    text: ChangeText,
  }),
  output: z.object({
    id: z.uuid(),
    version: z.string(),
    group: z.object({ id: z.string(), title: z.string() }),
    feature: z.string().nullable(),
    at: z.string(),
  }),
  async run({ input, ctx }) {
    if (ctx.actor.kind === "system") {
      throw new Forbidden({ message: "A change is asked by a person." });
    }
    const userId = ctx.actor.userId;
    // The agency never speaks as the client, whatever grants a person holds besides.
    if (await ctx.can("functional.write")) {
      throw new Forbidden({
        key: "functional.error.changeClientOnly",
        message: "Asking for a change is the client's",
      });
    }
    const text = textOf(input.text);
    const versions = await ctx.spec.versions();
    const version = clientVersionOf(versions);
    // Once she signed it, what she asks goes to a later version (her `Avancement`, KO-912): the team plans it there.
    const signed = version?.signed === true && !validating(version);
    if (!version || !(validating(version) || signed)) {
      throw new Invalid({
        key: "functional.error.notWithClient",
        message: "No version waits for the client's validation",
      });
    }
    const { organizationId, projectId } = projectOf(ctx);
    const db = requestsOf(ctx);
    // Two presses at once, or a validation meanwhile: the second waits for the first, then finds it.
    if (
      !(await db.tryLock(`functional-validation:${projectId}:${version.number}:${input.group}`))
    ) {
      throw new Conflict({ key: "functional.error.busy" });
    }
    const found = (await clientStateOf(ctx, version, versions)).groups.find(
      ({ group }) => group.id === input.group,
    );
    if (!found) throw new NotFound({ message: `No group ${input.group} in v${version.number}` });
    const feature =
      input.feature === undefined ? undefined : found.features[input.feature - 1]?.feature;
    if (input.feature !== undefined && !feature) {
      throw new NotFound({ message: `No feature ${input.feature} in ${input.group}` });
    }
    const where = { organizationId, projectId, version: version.number, groupId: input.group };
    // Validated in this version, or every feature of it validated since an earlier one (KO-608); a signed version's
    // groups are all validated, and a request there is for a later version.
    if (found.validated && !signed) {
      throw new Conflict({
        key: "functional.error.alreadyValidated",
        params: { group: found.group.title },
        message: "This group is already validated",
      });
    }
    const earlier = await db.select(functionalChangeRequests, { where });
    if (earlier.some((row) => row.answer === null || row.answer === undefined)) {
      throw new Conflict({
        key: "functional.error.changeWaiting",
        params: { group: found.group.title },
        message: "An earlier request on this group waits for its answer",
      });
    }
    if (ctx.spaceId === null)
      throw new Error("A change request is written in the project's space.");
    const row = await db.insert(functionalChangeRequests, {
      organizationId,
      spaceId: ctx.spaceId,
      projectId,
      version: version.number,
      groupId: input.group,
      ...(feature ? { featureId: feature.id, featureTitle: feature.title } : {}),
      userId,
      text,
    });
    const person = (await ctx.people.names([userId])).get(userId) ?? "";
    // The team answers from the Versions page, where "Chez Marie" lists what she asked (the sprint's decision).
    await ctx.people.notify({
      to: { holding: "functional.write" },
      app: "versions",
      message: message("functional.notice.changeRequested", {
        person,
        named: person === "" ? "no" : "yes",
        group: found.group.title,
      }),
      detail: message("functional.notice.changeRequestedDetail", { version: version.number }),
    });
    return {
      id: row.id,
      version: version.number,
      group: { id: found.group.id, title: found.group.title },
      feature: feature?.title ?? null,
      at: row.createdAt.toISOString(),
    };
  },
  log: ({ output }) =>
    message("functional.log.changeRequested", {
      group: output.group.title,
      version: output.version,
    }),
});

/** Where an answer planned the change (KO-607): the version, the feature written for it, and how. */
export const Planned = z.object({
  /** `0.2.0`. */
  version: z.string(),
  /** `F-020`. */
  feature: z.string(),
  title: z.string(),
  /** `modified`: the feature's modification for that version; `new`: a feature planned for that version itself. */
  change: z.enum(["new", "modified"]),
});
export type Planned = z.infer<typeof Planned>;

/** Two people adding a feature at the same moment take the same number: the second takes the next one. */
const NUMBER_TRIES = 5;

/**
 * A new feature of the request's group, titled after her words, planned for a version (`0.2.0`) or for "Later" (null):
 * what a request on a whole group becomes. Two people adding one at once: the second takes the next number.
 */
export async function requestedFeature(
  ctx: OperationContext,
  row: Pick<ChangeRequest, "groupId" | "text">,
  versions: readonly KitSpecVersion[],
  plannedFor: string | null,
): Promise<{ feature: string; title: string }> {
  const group = await groupOf(ctx, row.groupId);
  const addedIn = versions.find((version) => version.current)?.number;
  let used = await ctx.spec.keys(FEATURE_KIND);
  for (let tries = 1; ; tries += 1) {
    const data = {
      id: nextFeatureId(used),
      group: group.id,
      title: titleOfRequest(row.text),
      summary: "",
      description: row.text,
      criteria: [],
      ...(addedIn === undefined ? {} : { addedIn }),
    };
    try {
      await ctx.spec.write({ op: "create", kind: FEATURE_KIND, data, plannedFor });
    } catch (error) {
      if (!(error instanceof Conflict) || tries >= NUMBER_TRIES) throw error;
      used = [...used, data.id];
      continue;
    }
    return { feature: data.id, title: data.title };
  }
}

/**
 * Plans the change a request asks for in a later version (KO-607, ADR 0003): the modification of the feature named (the
 * one she asked from when none is), written as it stands in that version for the team to edit, or, for a request on the
 * whole group, a new feature of the group planned for that version, titled after her words. Nothing is written when the
 * feature already has its modification there or is planned there itself. Refused for an unknown version, one not above
 * the version she asked on, a signed or frozen one, one the spec is set aside from, and a feature of another group or
 * planned after that version.
 */
export async function planChange(
  ctx: OperationContext,
  row: ChangeRequest,
  planIn: { readonly version: string; readonly item?: string | undefined },
): Promise<Planned> {
  const { projectId } = projectOf(ctx);
  await lockSpec(ctx, projectId);
  const versions = await ctx.spec.versions();
  const number = planIn.version.replace(/^v/, "");
  const target = versions.find((version) => version.number === number);
  if (!target) {
    throw new Invalid({
      key: "functional.error.planUnknown",
      params: { version: number },
      message: `The project has no version ${number}`,
    });
  }
  if (rankOf(versions, target.number) <= rankOf(versions, row.version)) {
    throw new Invalid({
      key: "functional.error.planBelow",
      params: { version: row.version },
      message: "A requested change is planned in a version above the one she asked on",
    });
  }
  refuseLocked(versions, target.number);
  refuseDismissed(versions, target.number);
  const item = planIn.item ?? row.featureId ?? null;
  if (item === null) {
    const made = await requestedFeature(ctx, row, versions, target.number);
    return { version: target.number, ...made, change: "new" };
  }
  const feature = await featureOf(ctx, item);
  if (feature.group !== row.groupId) {
    throw new Invalid({
      key: "functional.error.planGroup",
      params: { id: feature.id },
      message: "The feature planned is one of the group she asked about",
    });
  }
  const planned = { version: target.number, feature: feature.id, title: feature.title };
  // Of no version yet: it is planned for that version itself.
  if (feature.plannedFor === null) {
    await ctx.spec.write({
      op: "update",
      kind: FEATURE_KIND,
      key: feature.id,
      baseVersion: feature.version,
      data: dataOf(feature),
      plannedFor: target.number,
    });
    return { ...planned, change: "new" };
  }
  if (feature.plannedFor === target.number) return { ...planned, change: "new" };
  if (rankOf(versions, feature.plannedFor) > rankOf(versions, target.number)) {
    throw new Invalid({
      key: "functional.error.planLater",
      params: { id: feature.id, version: feature.plannedFor },
      message: "The feature is planned for a later version",
    });
  }
  const { features, evolutions } = await storedHistory(ctx, versions);
  // A stored modification there (revision 0 is only what a signature left in the working copy) is already the plan.
  const stored = (change: { id: string; at: string; revision: number }) =>
    change.id === feature.id && change.at === target.number && change.revision > 0;
  if (evolutions.some(stored)) {
    return { ...planned, change: "modified" };
  }
  // Its modification starts as the feature stands in that version: the team then writes what she asked for.
  const at = featureAt(
    features.find((stored) => stored.id === feature.id) ?? feature,
    evolutions,
    versions,
    target.number,
  );
  await ctx.spec.write({
    op: "update",
    kind: FEATURE_KIND,
    key: feature.id,
    baseVersion: 0,
    data: dataOf(at.feature),
    evolution: target.number,
  });
  return { ...planned, title: at.feature.title, change: "modified" };
}

export const answerChange = defineOperation({
  id: "functional.answerChange",
  summary:
    "The team answers one change the client asked for on the Functional spec (functional.changes gives their ids), in plain text up to 2000 characters. The answer is signed with the display name of the person who writes it, shown to the client on the group, and she is told in her bell. A request is answered once: she asks again if she wants more. The group stays `change_requested` until she validates it. With `planIn` (`version`, such as 0.2.0, an unsigned version above the one she asked on, and optionally `item`, a feature of the group such as F-020), the answer also plans the change in that version: the modification of the feature (the one she asked from when no item is given) is written for that version, as the feature stands there, for the team to edit; for a request on the whole group and no item, a new feature of the group is planned for that version, titled after her words. The version then lists it as asked for by her. Say so in the answer.",
  permission: "functional.write",
  // It tells the client: from an agent, a person confirms it first.
  effect: "irreversible",
  input: clientChangeAnswerInput,
  output: z.object({
    id: z.uuid(),
    group: z.object({ id: z.string(), title: z.string() }),
    at: z.string(),
    /** Where the change was planned with the answer (KO-607); null without `planIn`. */
    planned: Planned.nullable(),
  }),
  async run({ input, ctx }) {
    if (ctx.actor.kind === "system") {
      throw new Forbidden({ message: "A change request is answered by a person." });
    }
    const userId = ctx.actor.userId;
    // The client side never answers itself: `functional.write` is the agency's, checked once more for an odd grant.
    if (!(await worksOnIt(ctx))) throw new NotFound();
    const text = textOf(input.text);
    const { organizationId, projectId } = projectOf(ctx);
    const db = requestsOf(ctx);
    if (!(await db.tryLock(`functional-change:${input.id}`))) {
      throw new Conflict({ key: "functional.error.busy" });
    }
    const [row] = await db.select(functionalChangeRequests, {
      where: { id: input.id, organizationId, projectId },
      limit: 1,
    });
    if (!row) throw new NotFound();
    if (row.answer !== null && row.answer !== undefined) {
      throw new Conflict({
        key: "functional.error.changeAnswered",
        message: "This request was already answered",
      });
    }
    const planned = input.planIn ? await planChange(ctx, row, input.planIn) : null;
    const at = new Date();
    await db.update(
      functionalChangeRequests,
      { id: row.id, organizationId, projectId },
      {
        answer: text,
        answeredByUserId: userId,
        answeredAt: at,
        ...(planned ? { plannedVersion: planned.version, plannedFeatureId: planned.feature } : {}),
      },
    );
    const groups = await versionGroups(ctx, row.version);
    const title = groups.find(({ group }) => group.id === row.groupId)?.group.title ?? row.groupId;
    if (row.userId) {
      const person = (await ctx.people.names([userId])).get(userId) ?? "";
      await ctx.people.notify({
        // She is told only while she still reads the project (unshared, she is not).
        to: { holding: "functional.read", userIds: [row.userId] },
        app: "idea",
        path: clientGroupRoute(row.groupId),
        message: message("functional.notice.changeAnswered", {
          person,
          named: person === "" ? "no" : "yes",
          group: title,
        }),
        detail: message("functional.notice.changeAnsweredDetail", {}),
      });
    }
    return { id: row.id, group: { id: row.groupId, title }, at: at.toISOString(), planned };
  },
  log: ({ output }) =>
    output.planned
      ? message("functional.log.changeAnsweredPlanned", {
          group: output.group.title,
          id: output.planned.feature,
          version: output.planned.version,
        })
      : message("functional.log.changeAnswered", { group: output.group.title }),
});

export const listChanges = defineOperation({
  id: "functional.changes",
  summary:
    "The changes the client asked for on the Functional spec of a version (the one handed to her unless `version` names another, such as 0.1.0), oldest first: the group (and feature) each is about, her words, when, who asked, and the team's answer with who wrote it and when (display names only). The team reads every request of the version and may answer (`canAnswer`); the client side reads the requests of the version handed to her only, and nothing of the agency's spec besides.",
  permission: "functional.read",
  effect: "read",
  input: clientChangesInput,
  output: clientChangesOutput,
  async run({ input, ctx }): Promise<ClientChanges> {
    const versions = await ctx.spec.versions();
    const version = versionNamed(versions, input.version);
    const team = await worksOnIt(ctx);
    const hers = version !== undefined && version.number === clientVersionOf(versions)?.number;
    if (!version || !(hers || team)) return { version: null, changes: [], canAnswer: false };
    const [rows, groups, canWrite] = await Promise.all([
      requestsFor(ctx, version.number),
      versionGroups(ctx, version.number),
      ctx.can("functional.write"),
    ]);
    const names = await ctx.people.names(peopleOf(rows));
    const caller = callerOf(ctx);
    const titleOf = (id: string) => groups.find(({ group }) => group.id === id)?.group.title ?? id;
    return {
      version: version.number,
      changes: rows.map((row) => changeView(row, titleOf(row.groupId), names, caller)),
      canAnswer: team && canWrite,
    };
  },
});
