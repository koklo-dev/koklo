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
  z,
} from "@koklo/kit";
import { functionalFeatureValidations, functionalValidations } from "../db/tables.ts";
import { byWaitingFirst, CHANGE_STATES } from "../domain/changes.ts";
import {
  CLIENT_GROUP_STATES,
  clientGroupState,
  clientVersionOf,
  elisionOf,
  handedToClient,
  laterOf,
  validating,
} from "../domain/client.ts";
import { byNumber, type Feature } from "../domain/spec.ts";
import { message } from "../messages.ts";
import { changeView, peopleOf, requestsFor } from "./changes.ts";
import {
  type ChangeCard,
  type ClientState,
  cardText,
  clientStateOf,
  validationsOf,
} from "./client-state.ts";
import { worksOnIt } from "./read.ts";
import { GroupId, storedFeatures, storedHistory } from "./shared.ts";
import { projectOf, versionNamed } from "./validation-store.ts";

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
const clientFeature = (feature: Feature) => ({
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

const ClientChangeCard = z.object({
  /** A feature the version adds, or one it changes. */
  kind: z.enum(["new", "modified"]),
  /** The group it is in (its folder and title), to open it. */
  group: z.object({ id: z.string(), title: z.string() }),
  /** Its place in the group as she reads it (1 for the first): how she opens it, validates it or asks about it. */
  feature: z.number().int().min(1),
  /** The feature's title, as the version holds it. */
  title: z.string(),
  /** What it does in her words: its summary, or for a modification the new text. */
  text: z.string(),
  /** For a modification that rewrites a line: the words it replaces; null otherwise. */
  instead: z.string().nullable(),
  /** Where it comes from: her own request (`requested`, with `requestedAt`), a new group, or its group. */
  where: z.enum(["requested", "new_group", "group"]),
  requestedAt: z.string().nullable(),
  state: z.enum(CHANGE_STATES),
  /** The fingerprint of the content she reads, to give back to `functional.validateChange`. */
  fingerprint: z.string(),
});

/**
 * What changes in the version handed to her after a signed one (KO-608): whether the version before is live, how many
 * changes and how many she validated, and the cards (what waits for her first). Null for a first version.
 */
const WhatChanges = z
  .object({
    /** The version before hers is delivered: her site is live, and does not move until these changes are tried. */
    live: z.boolean(),
    total: z.number().int(),
    validated: z.number().int(),
    changes: z.array(ClientChangeCard),
  })
  .nullable();

/** A change card as she reads it: her words, her group's place, never the feature's number. */
function cardView(card: ChangeCard): z.infer<typeof ClientChangeCard> {
  const { text, instead } = cardText(card);
  return {
    kind: card.kind,
    group: { id: card.group.id, title: card.group.title },
    feature: card.feature.position + 1,
    title: card.feature.feature.title,
    text,
    instead,
    where: card.requested ? "requested" : card.newGroup ? "new_group" : "group",
    requestedAt: card.requested?.at ?? null,
    state: card.state,
    fingerprint: card.feature.fingerprint,
  };
}

/** The changes of her version for her (`WhatChanges`), null without a signed version before it. */
function whatChangesOf(state: ClientState): z.infer<typeof WhatChanges> {
  if (!state.previous) return null;
  const changes = byWaitingFirst(state.changes.map(cardView));
  return {
    live: state.previous.state === "delivered",
    total: changes.length,
    validated: changes.filter((card) => card.state === "validated").length,
    changes,
  };
}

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
  whatChanges: null,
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
    /**
     * What changes in her version from the version before it, when that one or an earlier one is signed (KO-608): the
     * cards of `Ce qui change`. Null for a first version.
     */
    whatChanges: WhatChanges,
  }),
  async run({ ctx }) {
    const versions = await ctx.spec.versions();
    const version = clientVersionOf(versions);
    if (!version) return nothing;
    const requests = await requestsFor(ctx, version.number);
    const [state, later, mayValidate, mayRequest, maySign, agency] = await Promise.all([
      clientStateOf(ctx, version, versions, requests),
      laterByGroup(ctx, version.number, versions),
      ctx.can("functional.validate"),
      ctx.can("functional.comment"),
      ctx.can("versions.validate"),
      ctx.people.organizationName(),
    ]);
    const groups = state.groups;
    const submittedBy = version.submitted?.by ?? null;
    const signedBy = version.signature?.by ?? null;
    const canSign =
      maySign &&
      validating(version) &&
      groups.length > 0 &&
      groups.every((group) => group.validated !== null);
    // The next version is named only to the person about to sign, in the dialog (KO-605).
    const next = canSign ? await nextOf(ctx, version.number, versions) : null;
    const people = [
      ...new Set([
        ...(submittedBy ? [submittedBy] : []),
        ...(signedBy ? [signedBy] : []),
        ...groups.flatMap((group) => (group.validated?.by ? [group.validated.by] : [])),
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
      groups: groups.map(({ group, features, validated }) => {
        const asked = requests.filter((item) => item.groupId === group.id);
        return {
          id: group.id,
          title: group.title,
          description: group.description,
          state: clientGroupState(validated !== null, asked.length > 0),
          validated: validated
            ? {
                at: validated.at,
                by: (validated.by && names.get(validated.by)) || null,
                mine: validated.by !== null && validated.by === caller,
              }
            : null,
          features: features.map((item) => clientFeature(item.feature)),
          changes: asked.map((item) => changeView(item, group.title, names, caller)),
          later: later.get(group.id) ?? [],
        };
      }),
      whatChanges: whatChangesOf(state),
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
    const { groups } = await clientStateOf(ctx, version, versions);
    return {
      version: version.number,
      // Before it reaches her, nothing of the version counts as validated, even what an earlier version holds.
      validated: handedToClient(version)
        ? groups.filter((group) => group.validated !== null).length
        : 0,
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
    const versions = await ctx.spec.versions();
    const version = clientVersionOf(versions);
    if (!version || !validating(version)) {
      throw new Invalid({
        key: "functional.error.notWithClient",
        message: "No version waits for the client's validation",
      });
    }
    const { organizationId, projectId } = projectOf(ctx);
    const db = validationsOf(ctx);
    // Two presses at once: the second waits for the first, then finds it.
    if (
      !(await db.tryLock(`functional-validation:${projectId}:${version.number}:${input.group}`))
    ) {
      throw new Conflict({ key: "functional.error.busy" });
    }
    const found = (await clientStateOf(ctx, version, versions)).groups.find(
      ({ group }) => group.id === input.group,
    );
    if (!found) throw new NotFound({ message: `No group ${input.group} in v${version.number}` });
    // Validated in this version, or every feature of it validated (carried over from an earlier version, KO-608).
    if (found.validated) {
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

export const clientChanges = defineOperation({
  id: "functional.clientChanges",
  summary:
    "What changes in the version handed to the client after a signed one (KO-608), as she reads it in `Ce qui change`: each feature the version adds or changes from the version before it, in her words (its title, its summary or the new text, and the words it replaces), its group and its place there (never its number), whether it comes from her own request or is in a new group, and whether she validated it (`to_validate`, `validated`, `change_requested`). A feature she validated in an earlier version and unchanged since is not a change; one changed since needs her validation again. `version` is null and `changes` empty while no such version was handed to her.",
  permission: "functional.read",
  effect: "read",
  input: z.object({ projectId: z.uuid() }),
  output: z.object({
    version: z.string().nullable(),
    /** She may validate a change now (`functional.validateChange`). */
    canValidate: z.boolean(),
    whatChanges: WhatChanges,
  }),
  async run({ ctx }) {
    const versions = await ctx.spec.versions();
    const version = clientVersionOf(versions);
    if (!version) return { version: null, canValidate: false, whatChanges: null };
    const requests = await requestsFor(ctx, version.number);
    const [state, mayValidate] = await Promise.all([
      clientStateOf(ctx, version, versions, requests),
      ctx.can("functional.validate"),
    ]);
    const whatChanges = whatChangesOf(state);
    return {
      version: whatChanges ? version.number : null,
      canValidate: whatChanges !== null && mayValidate && validating(version),
      whatChanges,
    };
  },
});

export const validateChange = defineOperation({
  id: "functional.validateChange",
  summary:
    "The client validates one change of the version handed to her after a signed one (KO-608): a feature the version adds or changes, named by its group and its place in the group (1 for the first), with the `fingerprint` of the content she read (from functional.clientChanges). Her validation is bound to that content (ADR 0003): it holds in the versions after it while the feature does not change. Recorded, logged, and the team is told in their bell. Only the client side validates, in her own name. Refused while no version waits for her validation, for a feature that is not a change of the version, for one already validated, and when its content changed since she read it.",
  permission: "functional.validate",
  // It cannot be undone and it tells the team: from an agent, a person confirms it first.
  effect: "irreversible",
  input: z.object({
    projectId: z.uuid(),
    group: GroupId,
    feature: z.number().int().min(1).max(1000),
    fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  output: z.object({
    version: z.string(),
    group: z.object({ id: z.string(), title: z.string() }),
    title: z.string(),
    validatedAt: z.string(),
  }),
  async run({ input, ctx }) {
    if (ctx.actor.kind === "system") {
      throw new Forbidden({ message: "A change is validated by a person." });
    }
    const userId = ctx.actor.userId;
    // The agency never validates for the client, whatever grants a person holds besides.
    if (await ctx.can("functional.write")) {
      throw new Forbidden({
        key: "functional.error.clientOnly",
        message: "Validating is the client's",
      });
    }
    const versions = await ctx.spec.versions();
    const version = clientVersionOf(versions);
    if (!version || !validating(version)) {
      throw new Invalid({
        key: "functional.error.notWithClient",
        message: "No version waits for the client's validation",
      });
    }
    const { organizationId, projectId } = projectOf(ctx);
    const db = validationsOf(ctx);
    // Two presses at once, or her group's validation meanwhile: the second waits for the first, then finds it.
    if (
      !(await db.tryLock(`functional-validation:${projectId}:${version.number}:${input.group}`))
    ) {
      throw new Conflict({ key: "functional.error.busy" });
    }
    const state = await clientStateOf(ctx, version, versions);
    const card = state.changes.find(
      (item) => item.group.id === input.group && item.feature.position === input.feature - 1,
    );
    if (!card) {
      throw new NotFound({
        message: `No change at ${input.group}/${input.feature} in v${version.number}`,
      });
    }
    const title = card.feature.feature.title;
    if (card.feature.proof) {
      throw new Conflict({
        key: "functional.error.changeValidated",
        params: { title },
        message: "This change is already validated",
      });
    }
    if (card.feature.fingerprint !== input.fingerprint) {
      throw new Conflict({
        key: "functional.error.changeMoved",
        params: { title },
        message: "The change was edited since it was read",
      });
    }
    if (ctx.spaceId === null) throw new Error("A validation is written in the project's space.");
    const row = await db.insert(functionalFeatureValidations, {
      organizationId,
      spaceId: ctx.spaceId,
      projectId,
      version: version.number,
      featureId: card.feature.feature.id,
      groupId: card.group.id,
      fingerprint: card.feature.fingerprint,
      userId,
    });
    const person = (await ctx.people.names([userId])).get(userId) ?? "";
    await ctx.people.notify({
      to: { holding: "functional.write" },
      app: "functional",
      path: `/feature/${encodeURIComponent(card.feature.feature.id)}?at=${version.number}`,
      message: message("functional.notice.changeValidated", {
        person,
        named: person === "" ? "no" : "yes",
        title,
      }),
      detail: message("functional.notice.validatedDetail", { version: version.number }),
    });
    return {
      version: version.number,
      group: { id: card.group.id, title: card.group.title },
      title,
      validatedAt: row.createdAt.toISOString(),
    };
  },
  log: ({ output }) =>
    message("functional.log.changeValidated", {
      title: output.title,
      version: output.version,
    }),
});
