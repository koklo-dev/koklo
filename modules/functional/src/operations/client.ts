import {
  type ClientValidationProgress,
  Conflict,
  clientChange,
  clientValidationProgressInput,
  clientValidationProgressOutput,
  defineOperation,
  Forbidden,
  Invalid,
  type KitSpecVersion,
  NotFound,
  type OperationContext,
  type RowOf,
  z,
} from "@koklo/kit";
import { functionalValidations } from "../db/tables.ts";
import {
  CLIENT_GROUP_STATES,
  clientGroupState,
  clientVersionOf,
  elisionOf,
  handedToClient,
  laterOf,
  validating,
} from "../domain/client.ts";
import { byNumber } from "../domain/spec.ts";
import { message } from "../messages.ts";
import { changeView, peopleOf, requestsFor } from "./changes.ts";
import { worksOnIt } from "./read.ts";
import { GroupId, type StoredFeature, storedFeatures, storedHistory } from "./shared.ts";
import { projectOf, versionGroups, versionNamed } from "./validation-store.ts";

type Validation = RowOf<typeof functionalValidations>;

/**
 * The validations table across the spaces of the organization. The client side reads and writes rows of the project's
 * space, which her own spaces do not include: every query names the organization and the project of the call (checked
 * by the platform before `run`).
 */
const validationsOf = (ctx: OperationContext) => ctx.db.unscoped();

/** The validations recorded for a version, oldest first. */
async function validationsFor(ctx: OperationContext, version: string): Promise<Validation[]> {
  return validationsOf(ctx).select(functionalValidations, {
    where: { ...projectOf(ctx), version },
    orderBy: [{ column: "createdAt", direction: "asc" }],
  });
}

/**
 * The features of each group that are not in her version and come after it (`Prévu plus tard`, KO-508), oldest plan
 * first: only what the team kept (no proposal still to review), title and summary, and when as `next` or `later`.
 */
async function laterByGroup(
  ctx: OperationContext,
  version: string,
  versions: readonly KitSpecVersion[],
): Promise<ReadonlyMap<string, { title: string; summary: string; when: "next" | "later" }[]>> {
  const features = (await storedFeatures(ctx))
    .filter((feature) => !feature.toReview)
    .sort(byNumber);
  const byGroup = new Map<string, { title: string; summary: string; when: "next" | "later" }[]>();
  for (const feature of features) {
    if (feature.plannedFor === version) continue;
    const when = laterOf(feature.plannedFor, version, versions);
    if (when === null) continue;
    const list = byGroup.get(feature.group) ?? [];
    list.push({ title: feature.title, summary: feature.summary, when });
    byGroup.set(feature.group, list);
  }
  return byGroup;
}

/**
 * What the version after hers holds that is new to her (KO-605, `Pour la version suivante`): the titles of the features
 * planned for it and of the features it changes, only what the team kept; null when it holds none, or there is none.
 */
async function nextOf(
  ctx: OperationContext,
  version: string,
  versions: readonly KitSpecVersion[],
): Promise<{ version: string; items: string[] } | null> {
  const after = versions.find((item) => laterOf(item.number, version, versions) === "next");
  if (!after) return null;
  const { features, evolutions } = await storedHistory(ctx, versions);
  const added = features.filter(
    (feature) => feature.plannedFor === after.number && !feature.toReview,
  );
  const changed = features.flatMap((feature) => {
    if (feature.plannedFor === after.number || feature.toReview) return [];
    const change = evolutions.find((item) => item.id === feature.id && item.at === after.number);
    return change ? [{ ...feature, title: change.title }] : [];
  });
  const items = [...changed, ...added].sort(byNumber).map((feature) => feature.title);
  return items.length === 0 ? null : { version: after.number, items };
}

/** What she reads of a feature: its title, summary and criteria, by allow-list; numbers and the agency's fields never. */
const clientFeature = (feature: StoredFeature) => ({
  title: feature.title,
  summary: feature.summary,
  criteria: feature.criteria.map((criterion) => criterion.text),
});

const VERSION_STATES = [
  "ideas",
  "framing",
  "with_client",
  "changes_requested",
  "validated",
  "construction",
  "acceptance",
  "delivered",
] as const;

const ClientFeature = z.object({
  title: z.string(),
  summary: z.string(),
  /** Its acceptance criteria, in order ("Ce qui doit marcher"); their numbers stay the agency's. */
  criteria: z.array(z.string()),
});

const ClientGroup = z.object({
  /** The group's folder, to name it in a page's address and in `functional.validateGroup`. */
  id: z.string(),
  title: z.string(),
  description: z.string(),
  state: z.enum(CLIENT_GROUP_STATES),
  /** When it was validated and by whom (a display name, null for a former member), `mine` when by the caller. */
  validated: z.object({ at: z.string(), by: z.string().nullable(), mine: z.boolean() }).nullable(),
  features: z.array(ClientFeature),
  /** The changes asked on the group for the version and the team's answers, oldest first (KO-508). */
  changes: z.array(clientChange),
  /** The group's features planned after her version (`Prévu plus tard`): `next` version or `later`, never a number. */
  later: z.array(
    z.object({ title: z.string(), summary: z.string(), when: z.enum(["next", "later"]) }),
  ),
});

const nothing = {
  version: null,
  state: null,
  submitted: null,
  canValidate: false,
  canRequest: false,
  canSign: false,
  signature: null,
  next: null,
  agency: { name: "", elide: "no" as const },
  groups: [],
};

export const clientSpec = defineOperation({
  id: "functional.clientSpec",
  summary:
    "What the client reads of the Functional spec (KO-507), once a version was handed to her: the version and who sent it when, then each group of features planned for it (title, description, where it stands for her: to_validate, validated, or change_requested, and who validated it when), with each feature's title, summary and acceptance criteria in order. Feature and criterion numbers, Koklo's proposals and reasons, and the agency's review are never given. Empty while no version was submitted to the client. `canValidate` says whether the caller may validate groups now (functional.validateGroup), `canRequest` whether she may ask for a change (functional.requestChange). Each group also gives the changes asked on it with the team's answers, and its features planned after the version (`later`, said as the next version or later, never by number).",
  permission: "functional.read",
  effect: "read",
  input: z.object({ projectId: z.uuid() }),
  output: z.object({
    /** The version she reads (`0.1.0`); null while none was handed to her. */
    version: z.string().nullable(),
    state: z.enum(VERSION_STATES).nullable(),
    /** When the version was handed to her, and by whom (a display name; null for a former member). */
    submitted: z.object({ at: z.string(), by: z.string().nullable() }).nullable(),
    /** The caller holds `functional.validate` and the version waits for her validation. */
    canValidate: z.boolean(),
    /** The caller holds `functional.comment` and the version waits for her: she may ask for a change (KO-508). */
    canRequest: z.boolean(),
    /**
     * Every group is validated, the version waits for her and the caller holds `versions.validate`: she may sign it
     * (`versions.approve`, KO-605). The signature itself checks the rest (the lower versions signed).
     */
    canSign: z.boolean(),
    /** Once she signed the version (KO-605): when, and who (a display name; null for a former member). */
    signature: z.object({ at: z.string(), by: z.string().nullable() }).nullable(),
    /**
     * What is planned for the version after hers, as the signing dialog says it (`Pour la version suivante`): its
     * number and the titles of what it adds or changes (only what the team kept); null when nothing is planned there,
     * and until she may sign.
     */
    next: z.object({ version: z.string(), items: z.array(z.string()) }).nullable(),
    /** The agency's name, for `L’équipe d’Atelier Lumière reçoit votre demande`, and whether French elides before it. */
    agency: z.object({ name: z.string(), elide: z.enum(["yes", "no"]) }),
    groups: z.array(ClientGroup),
  }),
  async run({ ctx }) {
    const versions = await ctx.spec.versions();
    const version = clientVersionOf(versions);
    if (!version) return nothing;
    const [groups, validations, requests, later, mayValidate, mayRequest, maySign, agency] =
      await Promise.all([
        versionGroups(ctx, version.number),
        validationsFor(ctx, version.number),
        requestsFor(ctx, version.number),
        laterByGroup(ctx, version.number, versions),
        ctx.can("functional.validate"),
        ctx.can("functional.comment"),
        ctx.can("versions.validate"),
        ctx.people.organizationName(),
      ]);
    const submittedBy = version.submitted?.by ?? null;
    const signedBy = version.signature?.by ?? null;
    const done = new Set(validations.map((row) => row.groupId));
    const canSign =
      maySign &&
      validating(version) &&
      groups.length > 0 &&
      groups.every(({ group }) => done.has(group.id));
    // The next version is named only to the person about to sign, in the dialog (KO-605).
    const next = canSign ? await nextOf(ctx, version.number, versions) : null;
    const people = [
      ...new Set([
        ...(submittedBy ? [submittedBy] : []),
        ...(signedBy ? [signedBy] : []),
        ...validations.flatMap((row) => (row.userId ? [row.userId] : [])),
        ...peopleOf(requests),
      ]),
    ];
    const names = await ctx.people.names(people);
    const caller = ctx.actor.kind === "system" ? null : ctx.actor.userId;
    return {
      version: version.number,
      state: version.state ?? null,
      submitted: version.submitted
        ? { at: version.submitted.at, by: (submittedBy && names.get(submittedBy)) || null }
        : null,
      canValidate: mayValidate && validating(version),
      canRequest: mayRequest && validating(version),
      canSign,
      signature: version.signature
        ? { at: version.signature.at, by: (signedBy && names.get(signedBy)) || null }
        : null,
      next,
      agency: { name: agency, elide: elisionOf(agency) },
      groups: groups.map(({ group, features }) => {
        const row = validations.find((item) => item.groupId === group.id);
        const asked = requests.filter((item) => item.groupId === group.id);
        return {
          id: group.id,
          title: group.title,
          description: group.description,
          state: clientGroupState(row !== undefined, asked.length > 0),
          validated: row
            ? {
                at: row.createdAt.toISOString(),
                by: (row.userId && names.get(row.userId)) || null,
                mine: row.userId !== null && row.userId === caller,
              }
            : null,
          features: features.map(clientFeature),
          changes: asked.map((item) => changeView(item, group.title, names, caller)),
          later: later.get(group.id) ?? [],
        };
      }),
    };
  },
});

export const validationProgress = defineOperation({
  id: "functional.validationProgress",
  summary:
    "How far the client got validating the Functional spec of a version (the one handed to her unless `version` names another, such as 0.1.0): the groups she validated out of the groups planned for it. Zero out of them while the version was not handed to her. The client side is told of the version handed to her only: any other gives no version.",
  permission: "functional.read",
  effect: "read",
  input: clientValidationProgressInput,
  output: clientValidationProgressOutput,
  async run({ input, ctx }): Promise<ClientValidationProgress> {
    const versions = await ctx.spec.versions();
    const version = versionNamed(versions, input.version);
    // The client side is told of the version handed to her only: the agency's other versions are none of hers.
    const hers = version !== undefined && version.number === clientVersionOf(versions)?.number;
    if (!version || !(hers || (await worksOnIt(ctx)))) {
      return { version: null, validated: 0, total: 0 };
    }
    const groups = await versionGroups(ctx, version.number);
    const validations = handedToClient(version) ? await validationsFor(ctx, version.number) : [];
    const done = new Set(validations.map((row) => row.groupId));
    return {
      version: version.number,
      validated: groups.filter(({ group }) => done.has(group.id)).length,
      total: groups.length,
    };
  },
});

export const validateGroup = defineOperation({
  id: "functional.validateGroup",
  summary:
    "The client validates one group of the Functional spec of the version handed to her (KO-507): recorded for the version, the group and her, logged, and the team is told in their bell. Only the client side can validate, in her own name: nobody of the agency, and no agent of an agency member, can do it for her. Refused while no version waits for her validation, for a group the version does not hold, and for a group already validated.",
  permission: "functional.validate",
  // It cannot be undone and it tells the team: from an agent, a person confirms it first.
  effect: "irreversible",
  input: z.object({ projectId: z.uuid(), group: GroupId }),
  output: z.object({
    version: z.string(),
    group: z.object({ id: z.string(), title: z.string() }),
    validatedAt: z.string(),
  }),
  async run({ input, ctx }) {
    if (ctx.actor.kind === "system") {
      throw new Forbidden({ message: "A group is validated by a person." });
    }
    const userId = ctx.actor.userId;
    // The agency never validates for the client, whatever grants a person holds besides.
    if (await ctx.can("functional.write")) {
      throw new Forbidden({
        key: "functional.error.clientOnly",
        message: "Validating is the client's",
      });
    }
    const version = clientVersionOf(await ctx.spec.versions());
    if (!version || !validating(version)) {
      throw new Invalid({
        key: "functional.error.notWithClient",
        message: "No version waits for the client's validation",
      });
    }
    const found = (await versionGroups(ctx, version.number)).find(
      ({ group }) => group.id === input.group,
    );
    if (!found) throw new NotFound({ message: `No group ${input.group} in v${version.number}` });
    const { organizationId, projectId } = projectOf(ctx);
    const db = validationsOf(ctx);
    // Two presses at once: the second waits for the first, then finds it.
    if (
      !(await db.tryLock(`functional-validation:${projectId}:${version.number}:${input.group}`))
    ) {
      throw new Conflict({ key: "functional.error.busy" });
    }
    const [already] = await db.select(functionalValidations, {
      where: { organizationId, projectId, version: version.number, groupId: input.group },
      limit: 1,
    });
    if (already) {
      throw new Conflict({
        key: "functional.error.alreadyValidated",
        params: { group: found.group.title },
        message: "This group is already validated",
      });
    }
    if (ctx.spaceId === null) throw new Error("A validation is written in the project's space.");
    const row = await db.insert(functionalValidations, {
      organizationId,
      spaceId: ctx.spaceId,
      projectId,
      version: version.number,
      groupId: input.group,
      userId,
    });
    const person = (await ctx.people.names([userId])).get(userId) ?? "";
    await ctx.people.notify({
      to: { holding: "functional.write" },
      app: "functional",
      path: `/group/${encodeURIComponent(input.group)}`,
      message: message("functional.notice.validated", {
        person,
        named: person === "" ? "no" : "yes",
        group: found.group.title,
      }),
      detail: message("functional.notice.validatedDetail", { version: version.number }),
    });
    return {
      version: version.number,
      group: { id: found.group.id, title: found.group.title },
      validatedAt: row.createdAt.toISOString(),
    };
  },
  log: ({ output }) =>
    message("functional.log.groupValidated", {
      group: output.group.title,
      version: output.version,
    }),
});
