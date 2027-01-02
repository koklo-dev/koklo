import {
  compareVersions,
  currentVersionOf,
  FEATURE_KINDS,
  formatVersion,
  isSignable,
  isSigned,
  nextVersionOf,
  parseVersion,
  resolveVersion,
  VERSIONS_MODULE_ID,
  VERSIONS_PERMISSIONS,
  type VersionContent,
  versionOperationSpecs,
} from "@koklo/contract";
import {
  coreEvents,
  coreRoleGrants,
  coreShares,
  coreSpaces,
  members,
  projects,
  projectVersions,
  specChanges,
  specEntities,
  specEvolutions,
  users,
  versionDeliverables,
  versionFollows,
  versionSubmissions,
} from "@koklo/db";
import type { FramingOverview } from "@koklo/framing";
import {
  type AnyModule,
  type AnyOperation,
  type ClientChanges,
  type ClientValidationProgress,
  Conflict,
  DELIVERABLES,
  defineModule,
  defineOperation,
  Forbidden,
  Invalid,
  NotFound,
  type OperationContext,
  type ReviewSummary,
  type VersionDiff,
  type VersionRequests,
} from "@koklo/kit";
import {
  followedVersionOf,
  InvalidEntityError,
  moveEvolutionsOf,
  publish,
  readVersions,
  relogEvolutionsOf,
  signVersion,
  tagNameOf,
  type VersionRow,
  writeEntity,
  writeVersionsFile,
} from "@koklo/sync";
import {
  approveSpec,
  type Blocker,
  blockersOf,
  type DiffChange,
  deleteSpec,
  diffSpec,
  type ElementOrigin,
  elementsSpec,
  firstNameOf,
  followSpec,
  getSpec,
  markAcceptanceSpec,
  markAcceptedSpec,
  markBuildingSpec,
  remindRefusal,
  remindSpec,
  stepsOf,
  submitSpec,
  updateSpec,
  type VersionElement,
  type VersionPage,
  versionsMessage,
} from "@koklo/versions";
import { and, asc, desc, eq, inArray, isNull, min, ne, or, sql } from "drizzle-orm";
import type { ApiDeps } from "../deps.ts";
import { kitMessage } from "../messages.ts";
import { afterCommit, executorOf } from "./context.ts";
import { versionOf } from "./framing.ts";
import { personOf } from "./projects.ts";

const view = (row: VersionRow, currentId: string | undefined) => ({
  id: row.id,
  number: formatVersion(row),
  title: row.title,
  goal: row.goal,
  state: row.state,
  current: row.id === currentId,
  createdAt: row.createdAt.toISOString(),
});

/**
 * What each version holds and what is planned for no version (KO-601): the plannable elements of the project, where
 * they are planned and retired, and the deliverables frozen for each version.
 */
async function contentsOf(
  db: ApiDeps["db"],
  organizationId: string,
  projectId: string,
  versions: readonly VersionRow[],
): Promise<{ readonly byVersion: ReadonlyMap<string, VersionContent>; readonly later: number }> {
  const elements = await db
    .select({
      plannedVersionId: specEntities.plannedVersionId,
      retiredInVersionId: specEntities.retiredInVersionId,
    })
    .from(specEntities)
    .where(
      and(
        eq(specEntities.projectId, projectId),
        inArray(specEntities.kind, [...FEATURE_KINDS]),
        isNull(specEntities.deletedAt),
      ),
    );
  const frozen =
    versions.length === 0
      ? []
      : await db
          .select({ versionId: versionDeliverables.versionId, count: sql<number>`count(*)::int` })
          .from(versionDeliverables)
          .where(
            and(
              eq(versionDeliverables.organizationId, organizationId),
              inArray(
                versionDeliverables.versionId,
                versions.map((row) => row.id),
              ),
              eq(versionDeliverables.state, "frozen"),
              ne(versionDeliverables.deliverable, "versions"),
            ),
          )
          .groupBy(versionDeliverables.versionId);
  const frozenOf = new Map(frozen.map((row) => [row.versionId, row.count]));
  // The changes of elements of a lower version planned for each version (KO-604) count among what it holds.
  const evolutions = await db
    .select({ versionId: specEvolutions.versionId })
    .from(specEvolutions)
    .innerJoin(specEntities, eq(specEntities.id, specEvolutions.entityId))
    .where(
      and(
        eq(specEvolutions.projectId, projectId),
        isNull(specEvolutions.deletedAt),
        isNull(specEntities.deletedAt),
        inArray(specEntities.kind, [...FEATURE_KINDS]),
      ),
    );
  const byVersion = new Map(
    versions.map((row) => [
      row.id,
      {
        planned:
          elements.filter((element) => element.plannedVersionId === row.id).length +
          evolutions.filter((evolution) => evolution.versionId === row.id).length,
        features: resolveVersion(elements, versions, row.id).length,
        deliverables: frozenOf.get(row.id) ?? 0,
      },
    ]),
  );
  return {
    byVersion,
    later: elements.filter((element) => element.plannedVersionId === null).length,
  };
}

/** The person a call is for; null for the platform acting by itself. */
const userIdOf = (ctx: OperationContext): string | null =>
  ctx.actor.kind === "system" ? null : ctx.actor.userId;

/**
 * The project's versions with what each holds, the ideas kept for later, Koklo's proposal for the next number, the
 * client who validates and whether the person may open a version (KO-601).
 */
function versionsList(api: ApiDeps) {
  return defineOperation({
    ...versionOperationSpecs.list,
    async run({ input, ctx }) {
      const versions = await readVersions(api.db, input.projectId);
      const current = currentVersionOf(versions)?.id;
      const [contents, client, canManage, followed] = await Promise.all([
        contentsOf(api.db, ctx.organizationId, input.projectId, versions),
        validatingClientOf(ctx, input.projectId),
        ctx.can("versions.manage"),
        followedVersionOf(api.db, userIdOf(ctx), input.projectId, versions),
      ]);
      const empty = { planned: 0, features: 0, deliverables: 0 };
      return {
        versions: versions.map((row) => ({
          ...view(row, current),
          content: contents.byVersion.get(row.id) ?? empty,
          accepted: row.acceptedAt !== null,
          deliveredAt: row.deliveredAt?.toISOString() ?? null,
        })),
        later: contents.later,
        proposed: formatVersion(nextVersionOf(versions)),
        client: client ? firstNameOf(client.name) : null,
        canManage,
        followed: followed ? formatVersion(followed) : null,
      };
    },
  });
}

/**
 * Opens a version at the Ideas stage (ADR 0003). The version, `versions.yaml` and its change commit together, then the
 * sync is asked for. The project row is locked, so two creations never take the same number. Served by the Versions
 * module (`tell`), the team is told in its bell, and a click opens the new version's page (KO-601).
 */
function versionsCreate(api: ApiDeps, tell = false) {
  return defineOperation({
    ...versionOperationSpecs.create,
    async run({ input, ctx }) {
      const author = await personOf(api, ctx);
      const output = await api.db.transaction(async (tx) => {
        const [project] = await tx
          .select({ id: projects.id })
          .from(projects)
          .where(
            and(eq(projects.id, input.projectId), eq(projects.organizationId, ctx.organizationId)),
          )
          .for("update");
        if (!project) throw new NotFound({ message: `Project ${input.projectId} not found` });
        const versions = await readVersions(tx, project.id);
        const number =
          input.number === undefined ? nextVersionOf(versions) : parseVersion(input.number);
        if (!number)
          throw new Invalid({ key: "kit.error.invalidInput", params: { fields: "number" } });
        const params = { version: formatVersion(number) };
        if (versions.some((row) => compareVersions(row, number) === 0)) {
          throw new Conflict({ key: "kit.error.versionExists", params });
        }
        // v0.1.0 is the first version of every project, and nothing is inserted below a signed one.
        const lowest = versions.findLast((row) => isSigned(row.state)) ?? versions[0];
        if (lowest && compareVersions(number, lowest) < 0) {
          throw new Invalid({ key: "kit.error.versionTooLow", params });
        }
        const [row] = await tx
          .insert(projectVersions)
          .values({
            organizationId: ctx.organizationId,
            projectId: project.id,
            ...number,
            title: input.title,
            goal: input.goal,
            state: "ideas",
          })
          .returning();
        if (!row) throw new Error("Version not created");
        await writeVersionsFile(tx, api.codecs, project.id, author);
        return view(row, currentVersionOf([...versions, row])?.id);
      });
      if (tell) {
        await ctx.people.notify({
          to: { holding: "versions.read" },
          app: "versions",
          path: `/version/${output.number}`,
          message: versionsMessage("versions.notice.created", { version: output.number }),
          detail: versionsMessage("versions.notice.createdDetail", { author: author.name }),
        });
      }
      await api.requestSync(input.projectId);
      return output;
    },
    log: ({ output }) => kitMessage("kit.log.versionCreated", { version: output.number }),
  });
}

/**
 * The versions operations (KO-401), served on the three doors while `framing` is enabled. Versions are core tables, so
 * the platform registers them as its own; their permissions follow the modules enabled in the project's space, where
 * `versions` is one by default. `modules/versions` takes them over in sprint 6.
 */
export function versionsModule(api: ApiDeps): AnyModule {
  return defineModule({
    id: VERSIONS_MODULE_ID,
    name: "Versions",
    color: "#0891b2",
    spaces: ["product"],
    permissions: [...VERSIONS_PERMISSIONS],
    operations: [versionsList(api), versionsCreate(api)],
  });
}

/** The client a version goes to: a person of a Client space the project is shared with, holding the Client role. */
interface ValidatingClient {
  readonly id: string;
  readonly name: string;
  readonly company: string | null;
}

/**
 * The project's client who validates (KO-506): the first to arrive among the people holding the Client role (not the
 * Viewer, who reads only) in a Client space the project is shared with, and still in the organization.
 */
async function validatingClientOf(
  ctx: OperationContext,
  projectId: string,
): Promise<ValidatingClient | null> {
  const db = executorOf(ctx);
  const [row] = await db
    .select({ id: users.id, name: users.name, email: users.email, company: coreSpaces.name })
    .from(coreShares)
    .innerJoin(
      coreRoleGrants,
      and(
        eq(coreRoleGrants.scope, "space"),
        // A grant names its space as text.
        sql`${coreRoleGrants.scopeId} = ${coreShares.toSpaceId}::text`,
        eq(coreRoleGrants.role, "client"),
      ),
    )
    .innerJoin(coreSpaces, eq(coreSpaces.id, coreShares.toSpaceId))
    .innerJoin(users, eq(users.id, coreRoleGrants.userId))
    .innerJoin(
      members,
      and(eq(members.userId, users.id), eq(members.organizationId, ctx.organizationId)),
    )
    .where(
      and(
        eq(coreShares.organizationId, ctx.organizationId),
        eq(coreShares.resourceKind, "project"),
        eq(coreShares.resourceId, projectId),
        inArray(members.role, ["client", "business"]),
      ),
    )
    .orderBy(asc(coreRoleGrants.createdAt), asc(users.id))
    .limit(1);
  if (!row) return null;
  // A person who signed up with her address alone has no name yet: the part before the @ stands for it.
  const name = row.name.trim() || row.email.split("@")[0] || row.email;
  // A space made for a person with no company has no name: no company is said.
  return { id: row.id, name, company: row.company || null };
}

/** The latest submission of a version: the one in force. */
async function submissionOf(ctx: OperationContext, versionId: string) {
  const [row] = await executorOf(ctx)
    .select()
    .from(versionSubmissions)
    .where(
      and(
        eq(versionSubmissions.organizationId, ctx.organizationId),
        eq(versionSubmissions.versionId, versionId),
      ),
    )
    .orderBy(desc(versionSubmissions.submittedAt))
    .limit(1);
  return row;
}

/** The person may not read that module's counts. */
const isRefusal = (error: unknown) => error instanceof Forbidden || error instanceof NotFound;

/**
 * Koklo's proposals still waiting in the Review for the version: every module taking part (`review` in its manifest)
 * asked for its counts through the operations pipeline, as `review.overview` does, so no module is imported here. A
 * module that refuses its counts to the person is not taken as empty: `hidden` says so, and the version cannot be
 * submitted by that person (the platform offers no system call to count for her).
 */
async function waitingInReview(
  ctx: OperationContext,
  modules: readonly AnyModule[],
  projectId: string,
  version: string,
): Promise<{ readonly toReview: number; readonly hidden: boolean }> {
  const counts = await Promise.all(
    modules.flatMap((module) =>
      module.review
        ? [
            ctx
              .call<ReviewSummary>(module.review.summary, { projectId, version })
              .then((read): number | null => read.toReview)
              .catch((error: unknown) => {
                if (isRefusal(error)) return null;
                throw error;
              }),
          ]
        : [],
    ),
  );
  return {
    toReview: counts.reduce<number>((sum, count) => sum + (count ?? 0), 0),
    hidden: counts.includes(null),
  };
}

/**
 * How far the client got validating each deliverable of the version (KO-507): every module that records it
 * (`validation` in its manifest) asked through the operations pipeline, so no module is imported here. A module that
 * refuses its count to the person says nothing.
 */
async function clientProgressOf(
  ctx: OperationContext,
  modules: readonly AnyModule[],
  projectId: string,
  version: string,
): Promise<ReadonlyMap<string, ClientValidationProgress>> {
  const read = await Promise.all(
    modules.flatMap((module) =>
      module.validation
        ? [
            ctx
              .call<ClientValidationProgress>(module.validation.progress, { projectId, version })
              .then((progress) => [module.validation?.deliverable ?? "", progress] as const)
              .catch((error: unknown) => {
                if (isRefusal(error)) return null;
                throw error;
              }),
          ]
        : [],
    ),
  );
  return new Map(read.flatMap((entry) => (entry ? [entry] : [])));
}

/** A change the client asked for, as the page lists it (`changes` of `versions.get`). */
type ChangeLine = VersionPage["changes"][number];

/**
 * The changes the client asked for on the version and the team's answers (KO-508): every module that records them
 * (`validation.changes` in its manifest) asked through the operations pipeline, so no module is imported here. Each
 * open one carries the module's operation that answers it, when the person may answer. A module that refuses its
 * list to the person says nothing.
 */
async function changesOf(
  ctx: OperationContext,
  modules: readonly AnyModule[],
  projectId: string,
  version: string,
): Promise<ChangeLine[]> {
  const read = await Promise.all(
    modules.flatMap((module) => {
      const validation = module.validation;
      if (!validation?.changes) return [];
      return [
        ctx
          .call<ClientChanges>(validation.changes, { projectId, version })
          .then((list) =>
            list.changes.map(
              (change): ChangeLine => ({
                id: change.id,
                deliverable: validation.deliverable,
                part: change.part.title,
                item: change.item,
                text: change.text,
                at: change.at,
                author: change.author,
                answer: change.answer,
                answerWith:
                  list.canAnswer && change.answer === null
                    ? (validation.answerChange ?? null)
                    : null,
                plannedIn: change.plannedIn,
              }),
            ),
          )
          .catch((error: unknown) => {
            if (isRefusal(error)) return [];
            throw error;
          }),
      ];
    }),
  );
  return read.flat().sort((a, b) => a.at.localeCompare(b.at));
}

/** What the page and the submission read of a version: the framing, the Review, the client, the submission. */
async function factsOf(
  modules: readonly AnyModule[],
  ctx: OperationContext,
  input: { readonly projectId: string; readonly version?: string | undefined },
) {
  const versions = await readVersions(executorOf(ctx), input.projectId);
  const version = versionOf(versions, input.version, input.projectId);
  const number = formatVersion(version);
  const [framing, review, client, submission] = await Promise.all([
    ctx.call<FramingOverview>("framing.overview", { projectId: input.projectId, version: number }),
    waitingInReview(ctx, modules, input.projectId, number),
    validatingClientOf(ctx, input.projectId),
    submissionOf(ctx, version.id),
  ]);
  const functionalFrozen = framing.deliverables.some(
    (line) => line.id === "functional" && line.state === "frozen",
  );
  const blockers: Blocker[] = blockersOf({
    state: version.state,
    functionalFrozen,
    toReview: review.toReview,
    reviewHidden: review.hidden,
    hasClient: client !== null,
  });
  const toReview = review.toReview;
  const [progress, changes] = submission
    ? await Promise.all([
        clientProgressOf(ctx, modules, input.projectId, number),
        changesOf(ctx, modules, input.projectId, number),
      ])
    : [new Map<string, ClientValidationProgress>(), []];
  return {
    versions,
    version,
    number,
    framing,
    toReview,
    client,
    submission,
    blockers,
    progress,
    changes,
  };
}

type Facts = Awaited<ReturnType<typeof factsOf>>;

/** What the client receives and how far she got: the parts with content, the frozen Functional spec now. */
function partsOf(facts: Facts) {
  const functional = facts.framing.functional;
  const receives = functional
    ? [{ id: "functional" as const, groups: functional.groups, features: functional.features }]
    : [];
  // Her validations per group, as the module that records them counts them (KO-507); none counted without it.
  const progress = facts.submission
    ? receives.map((part) => {
        const counted = facts.progress.get(part.id);
        return {
          part: part.id,
          validated: counted?.validated ?? 0,
          total: counted?.total ?? part.groups,
        };
      })
    : [];
  return { receives, progress };
}

/** The project as the desktop's project card names it (KO-603): its name and when its idea was published. */
async function projectNamed(
  ctx: OperationContext,
  projectId: string,
): Promise<VersionPage["project"]> {
  const db = executorOf(ctx);
  const [[project], [published]] = await Promise.all([
    db
      .select({ name: projects.name })
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.organizationId, ctx.organizationId))),
    db
      .select({ at: min(coreEvents.occurredAt) })
      .from(coreEvents)
      .where(
        and(
          eq(coreEvents.organizationId, ctx.organizationId),
          eq(coreEvents.projectId, projectId),
          eq(coreEvents.name, "idea.published"),
        ),
      ),
  ]);
  return { name: project?.name ?? "", ideaPublishedAt: published?.at?.toISOString() ?? null };
}

const TAG_REASONS = ["sync", "unreachable", "blocked", "taken"] as const;

/** Why the tag is not set yet, as the worker wrote it (KO-606); null for none or for a reason this code does not know. */
const tagReasonOf = (error: string | null): (typeof TAG_REASONS)[number] | null =>
  TAG_REASONS.find((reason) => reason === error) ?? null;

function pageOf(
  facts: Facts,
  names: ReadonlyMap<string, string>,
  canManage: boolean,
  now: Date,
  timeZone: string,
  project: VersionPage["project"],
): VersionPage {
  const { framing, submission, client } = facts;
  const current = currentVersionOf(facts.versions)?.id;
  const frozenAt = framing.deliverables
    .filter((line) => line.state === "frozen" && line.changed)
    .map((line) => line.changed?.at ?? "")
    .sort()
    .at(-1);
  return {
    version: {
      number: facts.number,
      title: facts.version.title,
      goal: facts.version.goal,
      state: facts.version.state,
      createdAt: facts.version.createdAt.toISOString(),
    },
    versions: facts.versions.map((row) => ({
      number: formatVersion(row),
      state: row.state,
      current: row.id === current,
    })),
    steps: stepsOf(facts.version.state),
    framing: { frozen: framing.frozen, total: framing.total, frozenAt: frozenAt ?? null },
    contents: framing.deliverables.flatMap((line) =>
      line.id === "versions"
        ? []
        : [
            {
              deliverable: line.id,
              state: line.state,
              counts: line.id === "functional" ? framing.functional : null,
              // What the other deliverables hold, as their module says it (KO-1302).
              measures: line.measures ?? [],
            },
          ],
    ),
    ...partsOf(facts),
    blockers: facts.blockers,
    toReview: facts.toReview,
    client: client
      ? { name: client.name, firstName: firstNameOf(client.name), company: client.company }
      : null,
    submission: submission
      ? {
          at: submission.submittedAt.toISOString(),
          by: (submission.submittedBy && names.get(submission.submittedBy)) || null,
          note: submission.note,
          remindedAt: submission.remindedAt?.toISOString() ?? null,
          remindable:
            facts.version.state === "with_client" &&
            remindRefusal(submission, now, timeZone) === null,
        }
      : null,
    changes: facts.changes,
    canManage,
    project,
    signature: facts.version.validatedAt
      ? {
          at: facts.version.validatedAt.toISOString(),
          by: (facts.version.validatedBy && names.get(facts.version.validatedBy)) || null,
          fingerprint: facts.version.fingerprint,
          // Koklo sets it on the spec repository once the sync has committed the signed content (KO-606).
          tag: {
            name: tagNameOf(facts.version),
            state: facts.version.tagState ?? "pending",
            sha: facts.version.tagState === "set" ? facts.version.tagSha : null,
            reason: facts.version.tagState === "set" ? null : tagReasonOf(facts.version.tagError),
          },
        }
      : null,
    handTag: facts.version.handTagSha
      ? { name: tagNameOf(facts.version), sha: facts.version.handTagSha }
      : null,
  };
}

function versionsGet(modules: readonly AnyModule[]) {
  return defineOperation({
    ...getSpec,
    async run({ input, ctx }) {
      const facts = await factsOf(modules, ctx, input);
      const ids = [facts.submission?.submittedBy, facts.version.validatedBy].flatMap((id) =>
        id ? [id] : [],
      );
      const [names, canManage, project] = await Promise.all([
        ctx.people.names(ids),
        ctx.can("versions.manage"),
        projectNamed(ctx, input.projectId),
      ]);
      return pageOf(facts, names, canManage, new Date(), ctx.timeZone, project);
    },
  });
}

/** The refusal of a submission, from the first thing that keeps it. */
function refusalOf(blocker: Blocker, facts: Facts): Invalid | Conflict {
  const version = facts.number;
  switch (blocker) {
    case "submitted":
      return new Conflict({ key: "versions.error.submitted", params: { version } });
    case "notFrozen":
      return new Invalid({ key: "versions.error.notFrozen", params: { version } });
    case "toReview":
      return new Invalid({ key: "versions.error.toReview", params: { count: facts.toReview } });
    case "reviewHidden":
      return new Invalid({ key: "versions.error.reviewHidden" });
    default:
      return new Invalid({ key: "versions.error.noClient" });
  }
}

/** The link of the client's email: her project's "Votre projet" window (the Idea app's shared view). */
const projectLinkOf = (publicUrl: string, projectId: string) =>
  `${publicUrl}/?p=${encodeURIComponent(projectId)}&w=idea&f=idea`;

/** What the emails and the bell say about the version, its project and who sends it. */
async function wordsOf(ctx: OperationContext, projectId: string, client: ValidatingClient) {
  const author =
    ctx.actor.kind === "system"
      ? ""
      : ((await ctx.people.names([ctx.actor.userId])).get(ctx.actor.userId) ?? "");
  const [project] = await executorOf(ctx)
    .select({ name: projects.name })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.organizationId, ctx.organizationId)));
  return { author, project: project?.name ?? "", client: firstNameOf(client.name) };
}

/**
 * The client's email (a `notice` with the link to her project) and the line in her bell, for a submission or a
 * reminder. The email is queued once the operation commits, so a rolled-back submission sends nothing.
 */
async function tellClient(
  ctx: OperationContext,
  publicUrl: string,
  told: {
    readonly projectId: string;
    readonly client: ValidatingClient;
    readonly version: string;
    readonly reminder: boolean;
    readonly note: string;
  },
) {
  const words = await wordsOf(ctx, told.projectId, told.client);
  const params = { ...words, version: told.version };
  const body = told.reminder
    ? versionsMessage("versions.mail.remindBody", params)
    : told.note
      ? versionsMessage("versions.mail.submittedBodyNote", { ...params, note: told.note })
      : versionsMessage("versions.mail.submittedBody", params);
  await ctx.mail.send({
    to: { userId: told.client.id },
    organizationId: ctx.organizationId,
    content: {
      template: "notice",
      subject: told.reminder
        ? versionsMessage("versions.mail.remindSubject", params)
        : versionsMessage("versions.mail.submittedSubject", params),
      body,
      action: {
        label: versionsMessage("versions.mail.open", {}),
        url: projectLinkOf(publicUrl, told.projectId),
      },
    },
  });
  await ctx.people.notify({
    to: { holding: "project.read", userIds: [told.client.id] },
    app: "idea",
    message: told.reminder
      ? versionsMessage("versions.notice.reminded", { version: told.version })
      : versionsMessage("versions.notice.submitted", { version: told.version }),
    ...(told.reminder
      ? {}
      : { detail: versionsMessage("versions.notice.submittedDetail", { author: words.author }) }),
  });
  return words;
}

/** The project row locked, so that two submissions or reminders of one version never cross. */
async function lockProject(ctx: OperationContext, projectId: string) {
  const [row] = await executorOf(ctx)
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.organizationId, ctx.organizationId)))
    .for("update");
  if (!row) throw new NotFound({ message: `Project ${projectId} not found` });
}

/**
 * Hands the version to the client (KO-506): refused with the reason that keeps it; else the version moves to
 * `with_client` with `versions.yaml`, the submission is stored with the note, the client gets one email and a line in her
 * bell, and the team is told.
 */
function versionsSubmit(api: ApiDeps, modules: readonly AnyModule[], publicUrl: string) {
  return defineOperation({
    ...submitSpec,
    async run({ input, ctx }) {
      // A freeze, a reopening or a write of the Functional spec waits for the submission, and the other way round.
      await ctx.spec.lock("versions.error.busy");
      await lockProject(ctx, input.projectId);
      const facts = await factsOf(modules, ctx, input);
      const [blocker] = facts.blockers;
      if (blocker) throw refusalOf(blocker, facts);
      const client = facts.client;
      if (!client) throw new Invalid({ key: "versions.error.noClient" });
      const author = await personOf(api, ctx);
      const db = executorOf(ctx);
      const at = new Date();
      const [moved] = await db
        .update(projectVersions)
        .set({ state: "with_client", updatedAt: at })
        .where(
          and(
            eq(projectVersions.id, facts.version.id),
            inArray(projectVersions.state, ["ideas", "framing", "changes_requested"]),
          ),
        )
        .returning({ id: projectVersions.id });
      if (!moved) throw refusalOf("submitted", facts);
      await db.insert(versionSubmissions).values({
        organizationId: ctx.organizationId,
        projectId: input.projectId,
        versionId: facts.version.id,
        submittedBy: author.id,
        submittedAt: at,
        note: input.note,
        clientId: client.id,
      });
      await writeVersionsFile(db, api.codecs, input.projectId, author);
      const words = await tellClient(ctx, publicUrl, {
        projectId: input.projectId,
        client,
        version: facts.number,
        reminder: false,
        note: input.note,
      });
      await ctx.people.notify({
        to: { holding: "versions.read" },
        app: "versions",
        message: versionsMessage("versions.notice.submittedTeam", {
          version: facts.number,
          client: words.client,
        }),
        detail: versionsMessage("versions.notice.submittedTeamDetail", { author: words.author }),
      });
      // The open screens read again (the badge, the folder, this page); the sync commits `versions.yaml`.
      await publish(db, { type: "framing.changed", projectId: input.projectId });
      afterCommit(ctx, () => api.requestSync(input.projectId));
      return { version: facts.number, state: "with_client" as const, at: at.toISOString() };
    },
  });
}

/** Sends the client the version's email again (KO-506): once a day at most, the submission's own counted. */
function versionsRemind(publicUrl: string) {
  return defineOperation({
    ...remindSpec,
    async run({ input, ctx }) {
      await lockProject(ctx, input.projectId);
      const versions = await readVersions(executorOf(ctx), input.projectId);
      const version = versionOf(versions, input.version, input.projectId);
      const number = formatVersion(version);
      const submission = await submissionOf(ctx, version.id);
      if (version.state !== "with_client" || !submission) {
        throw new Invalid({ key: "versions.error.notWithClient", params: { version: number } });
      }
      const at = new Date();
      const refusal = remindRefusal(submission, at, ctx.timeZone);
      if (refusal) throw new Conflict({ key: `versions.error.${refusal}` });
      // The client it was sent to, or the one who validates now if she left.
      const client = await validatingClientOf(ctx, input.projectId);
      if (!client) throw new Invalid({ key: "versions.error.noClient" });
      await executorOf(ctx)
        .update(versionSubmissions)
        .set({ remindedAt: at, reminders: submission.reminders + 1 })
        .where(eq(versionSubmissions.id, submission.id));
      await tellClient(ctx, publicUrl, {
        projectId: input.projectId,
        client,
        version: number,
        reminder: true,
        note: "",
      });
      return { version: number, state: version.state, at: at.toISOString() };
    },
  });
}

/** The window and page of an element's sheet: the Functional app's feature (KO-602). */
const sheetOf = (id: string) => ({ app: "functional", path: `/feature/${encodeURIComponent(id)}` });

/** Where an element of a kind belongs: its deliverable and the window and page of its sheet. */
interface ElementPlace {
  readonly deliverable: VersionElement["deliverable"];
  open(
    key: string,
    data: Readonly<Record<string, unknown>>,
  ): { readonly app: string; readonly path: string };
}

/**
 * The plannable kinds a version lists, and where each belongs (KO-1302): the Functional spec's features, then the items
 * of every deliverable framed by its module (`framing.items` in its manifest), so no module is imported here.
 */
function elementPlaces(modules: readonly AnyModule[]): ReadonlyMap<string, ElementPlace> {
  const places = new Map<string, ElementPlace>(
    FEATURE_KINDS.map((kind) => [kind, { deliverable: "functional", open: sheetOf }]),
  );
  for (const module of modules) {
    const framing = module.framing;
    for (const item of framing?.items ?? []) {
      places.set(item.kind, {
        deliverable: framing?.deliverable ?? "functional",
        // `/tables/{group}/{key}`: the item's group, `-` while it is in none (KO-1306).
        open: (key, data) => ({
          app: framing?.app ?? module.id,
          path: item.open
            .replace(
              "{group}",
              encodeURIComponent(typeof data.group === "string" && data.group ? data.group : "-"),
            )
            .replace("{key}", encodeURIComponent(key)),
        }),
      });
    }
  }
  return places;
}

/** `F-009` before `F-031`, `F-100` after them. */
const byKey = (a: { readonly id: string }, b: { readonly id: string }) =>
  a.id.localeCompare(b.id, "en", { numeric: true });

/** The idea page a feature says it comes from (`source.page` of its data, KO-405), if any. */
function ideaPageOf(data: Record<string, unknown>): string | null {
  const source = data.source;
  if (typeof source !== "object" || source === null) return null;
  const page = (source as { page?: unknown }).page;
  return typeof page === "string" && page !== "" ? page : null;
}

/**
 * The elements planned for a version, or for none (`versionId` null: "Plus tard"), with where each comes from and its
 * state (KO-602). Where it comes from is read from the element's first change: who wrote it and when, a client's idea
 * when that person holds a client role, or the idea's page Koklo drew it from. The elements of a lower version whose
 * change is planned for this one (evolutions, KO-604) come as `modified`, with who planned the change and when.
 */
async function elementsIn(
  ctx: OperationContext,
  modules: readonly AnyModule[],
  projectId: string,
  versions: readonly VersionRow[],
  versionId: string | null,
): Promise<VersionElement[]> {
  const db = executorOf(ctx);
  const places = elementPlaces(modules);
  const kinds = [...places.keys()];
  const rows = await db
    .select({
      id: specEntities.id,
      kind: specEntities.kind,
      key: specEntities.key,
      data: specEntities.data,
      updatedAt: specEntities.updatedAt,
    })
    .from(specEntities)
    .where(
      and(
        eq(specEntities.projectId, projectId),
        inArray(specEntities.kind, kinds),
        isNull(specEntities.deletedAt),
        versionId === null
          ? isNull(specEntities.plannedVersionId)
          : eq(specEntities.plannedVersionId, versionId),
      ),
    );
  // The elements of a lower version whose change is planned for this one (KO-604): "Modifiée", as they will be there.
  const modified =
    versionId === null
      ? []
      : await db
          .select({
            id: specEntities.id,
            kind: specEntities.kind,
            key: specEntities.key,
            data: specEvolutions.data,
            updatedAt: specEvolutions.updatedAt,
          })
          .from(specEvolutions)
          .innerJoin(specEntities, eq(specEntities.id, specEvolutions.entityId))
          .where(
            and(
              eq(specEvolutions.projectId, projectId),
              eq(specEvolutions.versionId, versionId),
              isNull(specEvolutions.deletedAt),
              isNull(specEntities.deletedAt),
              inArray(specEntities.kind, kinds),
            ),
          );
  if (rows.length === 0 && modified.length === 0) return [];
  // Who planned each change, and when: its first logged change for this version.
  const changedFirst =
    modified.length === 0 || versionId === null
      ? []
      : await db
          .select({
            entityId: specChanges.entityId,
            authorId: specChanges.authorId,
            authorName: specChanges.authorName,
            at: specChanges.createdAt,
          })
          .from(specChanges)
          .where(
            inArray(
              specChanges.id,
              db
                .select({ id: min(specChanges.id) })
                .from(specChanges)
                .where(
                  and(
                    eq(specChanges.projectId, projectId),
                    eq(specChanges.targetVersionId, versionId),
                    inArray(
                      specChanges.entityId,
                      modified.map((row) => row.id),
                    ),
                  ),
                )
                .groupBy(specChanges.entityId),
            ),
          );
  const firsts =
    rows.length === 0
      ? []
      : await db
          .select({
            entityId: specChanges.entityId,
            authorId: specChanges.authorId,
            authorName: specChanges.authorName,
            at: specChanges.createdAt,
          })
          .from(specChanges)
          .where(
            inArray(
              specChanges.id,
              db
                .select({ id: min(specChanges.id) })
                .from(specChanges)
                .where(
                  and(
                    eq(specChanges.projectId, projectId),
                    inArray(
                      specChanges.entityId,
                      rows.map((row) => row.id),
                    ),
                  ),
                )
                .groupBy(specChanges.entityId),
            ),
          );
  const firstOf = new Map(firsts.map((row) => [row.entityId, row]));
  const changedOf = new Map(changedFirst.map((row) => [row.entityId, row]));
  const authors = [...new Set([...firsts, ...changedFirst].map((row) => row.authorId))];
  const clients =
    authors.length === 0
      ? []
      : await db
          .select({ userId: members.userId })
          .from(members)
          .where(
            and(
              eq(members.organizationId, ctx.organizationId),
              inArray(members.userId, authors),
              inArray(members.role, ["client", "business"]),
            ),
          );
  const isClient = new Set(clients.map((row) => row.userId));
  // The deliverables frozen for the version: their elements say so.
  const frozen = new Set<string>(
    versionId === null
      ? []
      : (
          await db
            .select({ deliverable: versionDeliverables.deliverable })
            .from(versionDeliverables)
            .where(
              and(
                eq(versionDeliverables.organizationId, ctx.organizationId),
                eq(versionDeliverables.versionId, versionId),
                eq(versionDeliverables.state, "frozen"),
              ),
            )
        ).map((row) => row.deliverable),
  );
  const firstVersion = versions[0]?.id;
  const placeOf = (kind: string): ElementPlace =>
    places.get(kind) ?? { deliverable: "functional", open: sheetOf };
  const stateOf = (deliverable: string): VersionElement["state"] =>
    versionId === null ? "unplanned" : frozen.has(deliverable) ? "frozen" : "toFrame";
  const target = versions.find((row) => row.id === versionId);
  const number = target ? formatVersion(target) : "";
  // What the client asked for and an answer planned in this version (KO-607): the origin names her and the date.
  const requested = target ? await requestedIn(ctx, modules, projectId, number) : new Map();
  const askedFor = (deliverable: string, id: string): ElementOrigin | null => {
    const asked = requested.get(`${deliverable}:${id}`);
    return asked
      ? { kind: "requested", by: asked.by ? firstNameOf(asked.by) || null : null, at: asked.at }
      : null;
  };
  const changes = modified.map((row): VersionElement => {
    const place = placeOf(row.kind);
    const first = changedOf.get(row.id);
    const by = first ? firstNameOf(first.authorName) || null : null;
    const at = (first?.at ?? row.updatedAt).toISOString();
    const sheet = place.open(row.key, row.data);
    return {
      deliverable: place.deliverable,
      id: row.key,
      title: typeof row.data.title === "string" ? row.data.title : row.key,
      change: "modified",
      origin:
        askedFor(place.deliverable, row.key) ??
        (first && isClient.has(first.authorId)
          ? { kind: "client", by, at }
          : { kind: "noted", by, at }),
      state: stateOf(place.deliverable),
      // The sheet opens as the element will be in this version.
      open: { app: sheet.app, path: `${sheet.path}?at=${number}` },
    };
  });
  return rows
    .map((row): VersionElement => {
      const place = placeOf(row.kind);
      const first = firstOf.get(row.id);
      const page = ideaPageOf(row.data);
      const by = first ? firstNameOf(first.authorName) || null : null;
      const at = (first?.at ?? row.updatedAt).toISOString();
      const origin: ElementOrigin =
        askedFor(place.deliverable, row.key) ??
        (page
          ? { kind: "idea", page, kept: versionId === null || versionId !== firstVersion }
          : first && isClient.has(first.authorId)
            ? { kind: "client", by, at }
            : { kind: "noted", by, at });
      return {
        deliverable: place.deliverable,
        id: row.key,
        title: typeof row.data.title === "string" ? row.data.title : row.key,
        change: "new",
        origin,
        state: stateOf(place.deliverable),
        open: place.open(row.key, row.data),
      };
    })
    .concat(changes)
    .sort(
      (a, b) =>
        DELIVERABLES.indexOf(a.deliverable) - DELIVERABLES.indexOf(b.deliverable) || byKey(a, b),
    );
}

/** The elements of a version, or of "Plus tard" (KO-602). */
function versionsElements(modules: readonly AnyModule[]) {
  return defineOperation({
    ...elementsSpec,
    async run({ input, ctx }) {
      const versions = await readVersions(executorOf(ctx), input.projectId);
      const version =
        input.version === null ? null : versionOf(versions, input.version, input.projectId);
      return {
        version: version ? formatVersion(version) : null,
        elements: await elementsIn(ctx, modules, input.projectId, versions, version?.id ?? null),
      };
    },
  });
}

/**
 * The elements a version holds because the client asked for them (KO-607), by `deliverable:id`: every module that says
 * so (`versionChanges.requested` in its manifest) asked through the operations pipeline. A module that refuses it to
 * the person says nothing.
 */
async function requestedIn(
  ctx: OperationContext,
  modules: readonly AnyModule[],
  projectId: string,
  version: string,
): Promise<ReadonlyMap<string, VersionRequests["requested"][number]>> {
  const read = await Promise.all(
    modules.flatMap((module) => {
      const part = module.versionChanges;
      if (!part?.requested) return [];
      return [
        ctx
          .call<VersionRequests>(part.requested, { projectId, version })
          .then((answer) =>
            answer.requested.map((asked) => [`${part.deliverable}:${asked.id}`, asked] as const),
          )
          .catch((error: unknown) => {
            if (isRefusal(error)) return [];
            throw error;
          }),
      ];
    }),
  );
  return new Map(read.flat());
}

/**
 * What changes from one version to another (KO-607, ADR 0003): every module that gives its part of the diff
 * (`versionChanges.diff` in its manifest) asked through the operations pipeline, so no module is imported here, in the
 * order of the framing folder's deliverables. `from` is the version just below `to` when left out. A module that
 * refuses its part to the person says nothing.
 */
function versionsDiff(modules: readonly AnyModule[]) {
  return defineOperation({
    ...diffSpec,
    async run({ input, ctx }) {
      const versions = await readVersions(executorOf(ctx), input.projectId);
      const to = versionOf(versions, input.to, input.projectId);
      const below = versions
        .filter((row) => compareVersions(row, to) < 0)
        .sort(compareVersions)
        .at(-1);
      const from =
        input.from === undefined ? below : versionOf(versions, input.from, input.projectId);
      if (!from) {
        throw new Invalid({
          key: "versions.error.noLower",
          params: { version: formatVersion(to) },
        });
      }
      const parts = modules
        .flatMap((module) => (module.versionChanges ? [module.versionChanges] : []))
        .sort((a, b) => DELIVERABLES.indexOf(a.deliverable) - DELIVERABLES.indexOf(b.deliverable));
      const read = await Promise.all(
        parts.map((part) =>
          ctx
            .call<VersionDiff>(part.diff, {
              projectId: input.projectId,
              from: formatVersion(from),
              to: formatVersion(to),
            })
            .then((diff) =>
              diff.changes.map(
                (change): DiffChange => ({ ...change, deliverable: part.deliverable }),
              ),
            )
            .catch((error: unknown) => {
              if (isRefusal(error)) return [];
              throw error;
            }),
        ),
      );
      const changes = read.flat();
      const count = (change: DiffChange["change"]) =>
        changes.filter((line) => line.change === change).length;
      return {
        from: { number: formatVersion(from), state: from.state },
        to: { number: formatVersion(to), state: to.state },
        changes,
        counts: {
          new: count("new"),
          modified: count("modified"),
          retired: count("retired"),
          deliverables: new Set(changes.map((line) => line.deliverable)).size,
        },
      };
    },
  });
}

/**
 * Writes each element planned for (or retired in) a version again, moved where `to` says or left in place, so that the
 * sync writes their `planned_for` anew: after a renumbering or a deletion, in the operation's transaction, each change
 * logged in the spec's change log. Gives how many were planned for it.
 */
async function rewriteElementsOf(
  api: ApiDeps,
  ctx: OperationContext,
  projectId: string,
  versionId: string,
  author: { readonly id: string; readonly name: string; readonly email: string },
  to?: string | null,
): Promise<number> {
  const db = executorOf(ctx);
  const rows = await db
    .select()
    .from(specEntities)
    .where(
      and(
        eq(specEntities.projectId, projectId),
        isNull(specEntities.deletedAt),
        or(
          eq(specEntities.plannedVersionId, versionId),
          eq(specEntities.retiredInVersionId, versionId),
        ),
      ),
    )
    .orderBy(asc(specEntities.kind), asc(specEntities.key));
  for (const row of rows) {
    const planned = row.plannedVersionId === versionId;
    await writeEntity(db, api.codecs, {
      op: "update",
      projectId,
      kind: row.kind,
      key: row.key,
      baseVersion: row.version,
      data: row.data,
      author,
      ...(to !== undefined && planned ? { plannedVersionId: to } : {}),
      ...(to !== undefined && row.retiredInVersionId === versionId
        ? { retiredInVersionId: to }
        : {}),
    });
  }
  return rows.filter((row) => row.plannedVersionId === versionId).length;
}

/** `versions.yaml` written, the open screens told, and the sync asked for once the transaction commits. */
async function afterVersionsChanged(api: ApiDeps, ctx: OperationContext, projectId: string) {
  const db = executorOf(ctx);
  await writeVersionsFile(db, api.codecs, projectId, await personOf(api, ctx));
  await publish(db, { type: "framing.changed", projectId });
  afterCommit(ctx, () => api.requestSync(projectId));
}

/**
 * Renames, renumbers, retitles an unsigned version or moves it from the ideas to framing (KO-602, ADR 0003). A new number
 * is refused when taken, below the last signed version (or the first one), and once the version was handed to the
 * client, whose validations and requests name it by its number; the elements planned for it are written again so their
 * files say the new number.
 */
function versionsUpdate(api: ApiDeps) {
  return defineOperation({
    ...updateSpec,
    async run({ input, ctx }) {
      await ctx.spec.lock("versions.error.busy");
      await lockProject(ctx, input.projectId);
      const db = executorOf(ctx);
      const versions = await readVersions(db, input.projectId);
      const version = versionOf(versions, input.version, input.projectId);
      const params = { version: formatVersion(version) };
      if (isSigned(version.state)) throw new Conflict({ key: "versions.error.signed", params });
      const set: Partial<typeof projectVersions.$inferInsert> = {};
      if (input.state === "framing" && version.state !== "framing") {
        if (version.state !== "ideas")
          throw new Invalid({ key: "versions.error.notIdeas", params });
        set.state = "framing";
      }
      const number = input.number === undefined ? undefined : parseVersion(input.number);
      if (input.number !== undefined && !number) {
        throw new Invalid({ key: "kit.error.invalidInput", params: { fields: "number" } });
      }
      const renumbered = number !== undefined && compareVersions(number, version) !== 0;
      if (number && renumbered) {
        const to = { version: formatVersion(number) };
        const others = versions.filter((row) => row.id !== version.id);
        if (others.some((row) => compareVersions(row, number) === 0)) {
          throw new Conflict({ key: "kit.error.versionExists", params: to });
        }
        const floor =
          others.findLast((row) => isSigned(row.state)) ??
          (versions[0]?.id === version.id ? undefined : versions[0]);
        if (floor && compareVersions(number, floor) < 0) {
          throw new Invalid({ key: "kit.error.versionTooLow", params: to });
        }
        if (await submissionOf(ctx, version.id)) {
          throw new Conflict({ key: "versions.error.renumberSubmitted", params });
        }
        Object.assign(set, number);
      }
      if (input.title !== undefined) set.title = input.title;
      if (input.goal !== undefined) set.goal = input.goal;
      const [row] = await db
        .update(projectVersions)
        .set({ ...set, updatedAt: new Date() })
        .where(eq(projectVersions.id, version.id))
        .returning();
      if (!row) throw new NotFound({ message: `No such version of project ${input.projectId}` });
      if (renumbered) {
        const author = await personOf(api, ctx);
        await rewriteElementsOf(api, ctx, input.projectId, version.id, author);
        // The changes planned for it move to the folder of its new number (KO-604).
        await relogEvolutionsOf(db, input.projectId, version.id, author);
      }
      await afterVersionsChanged(api, ctx, input.projectId);
      return { version: formatVersion(row), title: row.title, goal: row.goal, state: row.state };
    },
  });
}

/**
 * Deletes an unsigned version for good (KO-602, ADR 0003): the elements planned for it move to `moveTo` (another unsigned
 * version, or "Plus tard"), each written with its change logged, the version and what was stored for it go, and
 * `versions.yaml` follows, all in the operation's transaction. The project's last version stays.
 */
function versionsDelete(api: ApiDeps) {
  return defineOperation({
    ...deleteSpec,
    async run({ input, ctx }) {
      await ctx.spec.lock("versions.error.busy");
      await lockProject(ctx, input.projectId);
      const db = executorOf(ctx);
      const versions = await readVersions(db, input.projectId);
      const version = versionOf(versions, input.version, input.projectId);
      const params = { version: formatVersion(version) };
      if (isSigned(version.state)) throw new Conflict({ key: "versions.error.signed", params });
      if (versions.length === 1) throw new Invalid({ key: "versions.error.lastVersion", params });
      const target =
        input.moveTo === null ? null : versionOf(versions, input.moveTo, input.projectId);
      if (target?.id === version.id)
        throw new Invalid({ key: "versions.error.moveToSelf", params });
      if (target && isSigned(target.state)) {
        throw new Conflict({
          key: "versions.error.signed",
          params: { version: formatVersion(target) },
        });
      }
      const author = await personOf(api, ctx);
      // The changes planned for it go where the elements go, when they may; the others are set aside (KO-604).
      await moveEvolutionsOf(db, input.projectId, version.id, target?.id ?? null, author);
      let moved: number;
      try {
        moved = await rewriteElementsOf(
          api,
          ctx,
          input.projectId,
          version.id,
          author,
          target?.id ?? null,
        );
      } catch (error) {
        // An element moved at or above one of its own planned changes.
        if (error instanceof InvalidEntityError) {
          throw new Invalid({ key: "kit.error.invalidEntity", params: { reason: error.message } });
        }
        throw error;
      }
      await db.delete(projectVersions).where(eq(projectVersions.id, version.id));
      await afterVersionsChanged(api, ctx, input.projectId);
      return {
        version: formatVersion(version),
        movedTo: target ? formatVersion(target) : null,
        moved,
      };
    },
  });
}

/**
 * Chooses the version the person's desktop follows in a project (KO-603): kept per person and per project. The current
 * version (or null) removes the choice, so the desktop moves on with the current version once it is signed; any other
 * version is kept until it is deleted. The person's open screens read again.
 */
function versionsFollow() {
  return defineOperation({
    ...followSpec,
    async run({ input, ctx }) {
      const userId = userIdOf(ctx);
      if (userId === null) throw new Forbidden({ key: "kit.error.personOnly" });
      const db = executorOf(ctx);
      const versions = await readVersions(db, input.projectId);
      const current = currentVersionOf(versions);
      const version =
        input.version === null ? current : versionOf(versions, input.version, input.projectId);
      if (!version)
        throw new NotFound({ message: `No such version of project ${input.projectId}` });
      const mine = and(
        eq(versionFollows.userId, userId),
        eq(versionFollows.projectId, input.projectId),
      );
      if (version.id === current?.id) {
        await db.delete(versionFollows).where(mine);
      } else {
        await db
          .insert(versionFollows)
          .values({
            userId,
            organizationId: ctx.organizationId,
            projectId: input.projectId,
            versionId: version.id,
          })
          .onConflictDoUpdate({
            target: [versionFollows.userId, versionFollows.projectId],
            set: { versionId: version.id, updatedAt: new Date() },
          });
      }
      return { version: formatVersion(version), current: version.id === current?.id };
    },
  });
}

/**
 * The client signs the version handed to her (KO-605, ADR 0002 and 0003): only the version waiting for her, once every
 * part she receives is validated (asked of each module that records it, as the page counts it) and every lower version
 * is signed. In one transaction: the content is copied with its fingerprint, the version moves to `validated` with who
 * signed and when, the next version's evolutions fold into the working copy (each write logged), and `versions.yaml`
 * follows. The team is told; the sync and the tag (KO-606) are asked for once it commits.
 */
function versionsApprove(api: ApiDeps, modules: readonly AnyModule[]) {
  return defineOperation({
    ...approveSpec,
    async run({ input, ctx }) {
      if (ctx.actor.kind === "system") throw new Forbidden({ key: "kit.error.personOnly" });
      // A write of the spec waits for the signature, and the other way round.
      await ctx.spec.lock("versions.error.busy");
      await lockProject(ctx, input.projectId);
      const db = executorOf(ctx);
      const versions = await readVersions(db, input.projectId);
      const version =
        input.version === undefined
          ? versions.find((row) => row.state === "with_client")
          : versionOf(versions, input.version, input.projectId);
      if (!version) {
        throw new Invalid({
          key: "versions.error.notToSign",
          params: { version: input.version?.replace(/^v/, "") ?? "" },
        });
      }
      const number = formatVersion(version);
      const params = { version: number };
      if (isSigned(version.state))
        throw new Conflict({ key: "versions.error.alreadySigned", params });
      if (version.state !== "with_client") {
        throw new Invalid({ key: "versions.error.notToSign", params });
      }
      const order = isSignable(version, versions);
      if (!order.signable) {
        throw new Invalid({
          key: "versions.error.lowerUnsigned",
          params: { version: number, lower: formatVersion(order.first) },
        });
      }
      // Every part she receives, validated: each module that records her validations says so.
      const progress = await clientProgressOf(ctx, modules, input.projectId, number);
      const parts = modules.flatMap((module) => (module.validation ? [module.validation] : []));
      const complete =
        parts.length > 0 &&
        parts.every((part) => {
          const counted = progress.get(part.deliverable);
          return (
            counted !== undefined &&
            counted.version === number &&
            counted.total > 0 &&
            counted.validated === counted.total
          );
        });
      if (!complete) throw new Invalid({ key: "versions.error.notAllValidated", params });
      const author = await personOf(api, ctx);
      const at = new Date();
      // The version moves to validated and `versions.yaml` follows before the fold: the commit the tag goes on
      // (KO-606) says it is signed and holds `content.yaml`, the next one brings the next version's changes.
      const signature = await signVersion(db, api.codecs, {
        organizationId: ctx.organizationId,
        projectId: input.projectId,
        versionId: version.id,
        author,
        at,
        sealed: async ({ fingerprint }) => {
          const [moved] = await db
            .update(projectVersions)
            .set({
              state: "validated",
              validatedAt: at,
              validatedBy: author.id,
              fingerprint,
              updatedAt: at,
            })
            .where(
              and(eq(projectVersions.id, version.id), eq(projectVersions.state, "with_client")),
            )
            .returning({ id: projectVersions.id });
          if (!moved) throw new Conflict({ key: "versions.error.alreadySigned", params });
          await writeVersionsFile(db, api.codecs, input.projectId, author);
        },
      });
      await ctx.people.notify({
        to: { holding: "versions.read" },
        app: "versions",
        path: `/version/${number}`,
        message: versionsMessage("versions.notice.signed", {
          version: number,
          client: firstNameOf(author.name),
        }),
        detail: versionsMessage("versions.notice.signedDetail", { version: number }),
      });
      // The open screens read again; the sync commits the snapshot's fold and `versions.yaml`, then the tag is set.
      await publish(db, { type: "framing.changed", projectId: input.projectId });
      afterCommit(ctx, () => api.requestSync(input.projectId, { immediate: true }));
      afterCommit(ctx, async () => {
        await api.tagQueue?.send({ projectId: input.projectId, versionId: version.id });
      });
      return {
        version: number,
        state: "validated" as const,
        at: at.toISOString(),
        fingerprint: signature.fingerprint,
        elements: signature.elements,
      };
    },
  });
}

/**
 * A signed version is being built (KO-902): the Tickets app created its tickets, so it moves from `validated` to
 * `construction`, which Versions and the project's badge say ("en construction"), and `versions.yaml` follows in the
 * operation's transaction. A version further on is left as it is; an unsigned one is refused.
 */
function versionsMarkBuilding(api: ApiDeps) {
  return defineOperation({
    ...markBuildingSpec,
    async run({ input, ctx }) {
      await lockProject(ctx, input.projectId);
      const db = executorOf(ctx);
      const versions = await readVersions(db, input.projectId);
      const version = versionOf(versions, input.version, input.projectId);
      const number = formatVersion(version);
      if (!isSigned(version.state)) {
        throw new Invalid({ key: "versions.error.notSignedYet", params: { version: number } });
      }
      if (version.state !== "validated") {
        return {
          version: number,
          state: version.state as "construction" | "acceptance" | "delivered",
          changed: false,
        };
      }
      await db
        .update(projectVersions)
        .set({ state: "construction", updatedAt: new Date() })
        .where(and(eq(projectVersions.id, version.id), eq(projectVersions.state, "validated")));
      await afterVersionsChanged(api, ctx, input.projectId);
      return { version: number, state: "construction" as const, changed: true };
    },
  });
}

/**
 * A version being built is tried (KO-1002): the Acceptance app opened its campaign, so it moves from `construction` to
 * `acceptance`, which Versions and the project's badge say ("en recette"), and `versions.yaml` follows in the
 * operation's transaction. A version already in acceptance or delivered is left as it is; one not being built is refused.
 */
function versionsMarkAcceptance(api: ApiDeps) {
  return defineOperation({
    ...markAcceptanceSpec,
    async run({ input, ctx }) {
      await lockProject(ctx, input.projectId);
      const db = executorOf(ctx);
      const versions = await readVersions(db, input.projectId);
      const version = versionOf(versions, input.version, input.projectId);
      const number = formatVersion(version);
      if (version.state === "acceptance" || version.state === "delivered") {
        return { version: number, state: version.state, changed: false };
      }
      if (version.state !== "construction") {
        throw new Invalid({ key: "versions.error.notBuilding", params: { version: number } });
      }
      await db
        .update(projectVersions)
        .set({ state: "acceptance", updatedAt: new Date() })
        .where(and(eq(projectVersions.id, version.id), eq(projectVersions.state, "construction")));
      await afterVersionsChanged(api, ctx, input.projectId);
      return { version: number, state: "acceptance" as const, changed: true };
    },
  });
}

/**
 * The client accepted a version in acceptance (KO-1010): the Acceptance app records when she signed its report and the
 * commit her signature is tied to, which Versions, the badges and the `koklo/version` check read. The version stays in
 * acceptance until Delivery sets `delivered`; only the client does it (`acceptance.sign`, human-only).
 */
function versionsMarkAccepted(api: ApiDeps) {
  return defineOperation({
    ...markAcceptedSpec,
    async run({ input, ctx }) {
      await lockProject(ctx, input.projectId);
      const db = executorOf(ctx);
      const versions = await readVersions(db, input.projectId);
      const version = versionOf(versions, input.version, input.projectId);
      const number = formatVersion(version);
      if (version.state !== "acceptance") {
        throw new Invalid({ key: "versions.error.notInAcceptance", params: { version: number } });
      }
      const [row] = await db
        .select({ at: projectVersions.acceptedAt, commit: projectVersions.acceptedCommit })
        .from(projectVersions)
        .where(eq(projectVersions.id, version.id));
      if (row?.at && row.commit === input.commit) {
        return { version: number, commit: input.commit, at: row.at.toISOString(), changed: false };
      }
      const at = new Date();
      await db
        .update(projectVersions)
        .set({ acceptedAt: at, acceptedCommit: input.commit, updatedAt: at })
        .where(eq(projectVersions.id, version.id));
      await afterVersionsChanged(api, ctx, input.projectId);
      return { version: number, commit: input.commit, at: at.toISOString(), changed: true };
    },
  });
}

/** Koklo writes `versions.yaml` when a version goes live: no person acts (the site answered, KO-1105). */
const KOKLO_AUTHOR = { id: "koklo", name: "Koklo", email: "noreply@koklo.invalid" };

/**
 * A signed version went live (KO-1105): Delivery saw its go-live deployment succeed and its site answer, so it moves to
 * `delivered` with the time it did, which Versions, the badges and the desktops read; `versions.yaml` follows, written by
 * Koklo, and the sync is asked for once the transaction commits. Run as the platform (no person merges nor deploys in
 * Koklo); a version already delivered, or not signed, is left as it is. Returns whether it moved.
 */
export async function markVersionDelivered(
  api: ApiDeps,
  projectId: string,
  number: string,
  at: Date = new Date(),
): Promise<boolean> {
  const moved = await api.db.transaction(async (tx) => {
    await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, projectId))
      .for("update");
    const versions = await readVersions(tx, projectId);
    const version = versions.find((row) => formatVersion(row) === number.replace(/^v/, ""));
    if (!version || !["validated", "construction", "acceptance"].includes(version.state))
      return false;
    await tx
      .update(projectVersions)
      .set({ state: "delivered", deliveredAt: at, updatedAt: at })
      .where(and(eq(projectVersions.id, version.id), ne(projectVersions.state, "delivered")));
    await writeVersionsFile(tx, api.codecs, projectId, KOKLO_AUTHOR);
    await publish(tx, { type: "framing.changed", projectId });
    return true;
  });
  if (moved) await api.requestSync(projectId);
  return moved;
}

/**
 * The Versions module's operations (KO-506, KO-602), when it is on: `versions.list` and `versions.create` as the
 * platform served them, then the page of any version and its elements (or those of "Plus tard"), changing and deleting
 * an unsigned version, choosing the version the person's desktop follows (KO-603), submitting it to the client and
 * reminding her, and the client's signature (KO-605). `modules` are the enabled ones,
 * whose Review participations count what still waits.
 */
export function versionsOperations(
  api: ApiDeps,
  modules: readonly AnyModule[],
  publicUrl: string,
): readonly AnyOperation[] {
  return [
    versionsList(api),
    versionsCreate(api, true),
    versionsGet(modules),
    versionsElements(modules),
    versionsDiff(modules),
    versionsFollow(),
    versionsUpdate(api),
    versionsDelete(api),
    versionsSubmit(api, modules, publicUrl),
    versionsRemind(publicUrl),
    versionsApprove(api, modules),
    versionsMarkBuilding(api),
    versionsMarkAcceptance(api),
    versionsMarkAccepted(api),
  ];
}
