import {
  currentVersionOf,
  formatVersion,
  isSigned,
  parseVersion,
  resolveVersion,
} from "@koklo/contract";
import { specEntities, versionDeliverables } from "@koklo/db";
import {
  deliverableKinds,
  dismissSpec,
  type FramingDeliverable,
  framingOf,
  freezeSpec,
  overviewSpec,
  reopenSpec,
  restoreSpec,
} from "@koklo/framing";
import { functionalRuns, isRunning, type RunStatus, seenAs } from "@koklo/functional";
import {
  type AnyModule,
  type AnyOperation,
  Conflict,
  type DeliverableMeasure,
  defineOperation,
  Forbidden,
  type FramingParticipation,
  type FramingState,
  Invalid,
  NotFound,
  type OperationContext,
} from "@koklo/kit";
import { publish, readVersions, type VersionRow } from "@koklo/sync";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { ApiDeps } from "../deps.ts";
import { executorOf } from "./context.ts";

/** The version named, or the current one; with every version signed, the latest (what the project last framed). */
export function versionOf(
  versions: readonly VersionRow[],
  asked: string | undefined,
  projectId: string,
): VersionRow {
  const number = asked === undefined ? undefined : parseVersion(asked);
  const version =
    asked === undefined
      ? (currentVersionOf(versions) ?? versions.at(-1))
      : versions.find((row) => number && formatVersion(row) === formatVersion(number));
  if (!version) throw new NotFound({ message: `No such version of project ${projectId}` });
  return version;
}

const storedOf = (ctx: OperationContext, versionId: string) =>
  executorOf(ctx)
    .select()
    .from(versionDeliverables)
    .where(
      and(
        eq(versionDeliverables.organizationId, ctx.organizationId),
        eq(versionDeliverables.versionId, versionId),
      ),
    );

const elementsOf = (ctx: OperationContext, projectId: string, kinds: readonly string[]) =>
  executorOf(ctx)
    .select({
      kind: specEntities.kind,
      data: specEntities.data,
      plannedVersionId: specEntities.plannedVersionId,
      retiredInVersionId: specEntities.retiredInVersionId,
    })
    .from(specEntities)
    .where(
      and(
        eq(specEntities.projectId, projectId),
        inArray(specEntities.kind, [...kinds]),
        isNull(specEntities.deletedAt),
      ),
    );

/**
 * What the Functional spec holds for exactly that version, as the window filtered on it counts it: the features planned
 * for it, and those of a lower version whose change is planned for it (KO-604; once the lower version is signed, the
 * working copy holds that change, KO-605). With the Functional module on, it reads the latter, so a version that only
 * changes features of the one before it can be frozen and submitted (KO-609); without it, only the features planned.
 */
async function functionalContent(
  ctx: OperationContext,
  projectId: string,
  version: VersionRow,
  functional: boolean,
) {
  const features = (await elementsOf(ctx, projectId, ["functional.feature"])).filter(
    (element) => element.plannedVersionId === version.id,
  );
  const data = features.map(
    (element) => element.data as { group?: string; criteria?: unknown[]; toReview?: boolean },
  );
  const toReview = data.filter((feature) => feature.toReview).length;
  if (!functional) {
    return {
      groups: new Set(data.map((feature) => feature.group ?? "")).size,
      features: features.length,
      criteria: data.reduce((sum, feature) => sum + (feature.criteria?.length ?? 0), 0),
      toReview,
    };
  }
  const listed = await ctx.call<{
    total: number;
    groups: readonly { featureCount: number; criteriaCount: number }[];
  }>("functional.list", { projectId, version: formatVersion(version), pageSize: 0 });
  const groups = listed.groups.filter((group) => group.featureCount > 0);
  return {
    groups: groups.length,
    features: listed.total,
    criteria: groups.reduce((sum, group) => sum + group.criteriaCount, 0),
    toReview,
  };
}

/** The modules whose deliverable is framed here (`framing` in their manifest, KO-1302), in the folder's order. */
export const framingParticipants = (modules: readonly AnyModule[]): FramingParticipation[] =>
  modules.flatMap((module) => (module.framing ? [module.framing] : []));

/** The person may not read that module's deliverable: the folder says nothing of it, as the Review does. */
const isRefusal = (error: unknown) => error instanceof Forbidden || error instanceof NotFound;

/**
 * Where each framed deliverable stands for the version, each module asked through the operations pipeline, so no
 * module is imported here and each checks its own permission. One that refuses or fails says nothing; the others
 * still answer.
 */
async function participantStates(
  ctx: OperationContext,
  participants: readonly FramingParticipation[],
  projectId: string,
  version: string,
): Promise<ReadonlyMap<FramingDeliverable, FramingState>> {
  const read = await Promise.all(
    participants.map((participant) =>
      ctx
        .call<FramingState>(participant.state, { projectId, version })
        .then((state) => [participant.deliverable, state] as const)
        .catch((error: unknown) => {
          if (!isRefusal(error)) {
            ctx.log.error("framing state failed", {
              operation: participant.state,
              error: String(error),
            });
          }
          return null;
        }),
    ),
  );
  return new Map(read.flatMap((entry) => (entry ? [entry] : [])));
}

/** The first name of the project's client, from what Project info reads; null when there is none. */
async function clientOf(ctx: OperationContext, projectId: string): Promise<string | null> {
  try {
    const { clients } = await ctx.call<{ clients: { name: string; role: string | null }[] }>(
      "projects.people",
      { projectId },
    );
    const client = clients.find((person) => person.role !== "business") ?? clients[0];
    return client?.name.trim().split(/\s+/)[0] ?? null;
  } catch {
    // Someone who may not read the project's people is told "the client".
    return null;
  }
}

/**
 * `framing.overview` (KO-402): the deliverables of one version, from `version_deliverables` and each deliverable's
 * elements. The door has checked that the person reads the project and holds `framing.read` there.
 */
function framingOverview(
  api: ApiDeps,
  functional: boolean,
  participants: readonly FramingParticipation[],
) {
  return defineOperation({
    ...overviewSpec,
    async run({ input, ctx }) {
      const versions = await readVersions(api.db, input.projectId);
      const version = versionOf(versions, input.version, input.projectId);
      const kinds = Object.entries(deliverableKinds(functional)) as [
        FramingDeliverable,
        readonly string[],
      ][];
      const [stored, elements, canManage, states] = await Promise.all([
        storedOf(ctx, version.id),
        elementsOf(
          ctx,
          input.projectId,
          kinds.flatMap(([, list]) => list),
        ),
        ctx.can("framing.manage"),
        participantStates(ctx, participants, input.projectId, formatVersion(version)),
      ]);
      const content = [
        ...resolveVersion(elements, versions, version.id),
        // A group is planned for no version: a Functional spec with groups and no feature yet is already in progress.
        ...elements.filter((element) => element.kind === "functional.group"),
      ];
      const started = new Set([
        ...kinds
          .filter(([, list]) => content.some((element) => list.includes(element.kind)))
          .map(([deliverable]) => deliverable),
        // The other deliverables say it themselves (KO-1302).
        ...[...states].filter(([, state]) => state.started).map(([deliverable]) => deliverable),
      ]);
      const framing = framingOf({
        stored,
        started,
        versionState: version.state,
        available: ["functional", ...participants.map((participant) => participant.deliverable)],
      });
      const settled = stored.filter((row) => row.state !== "open");
      const names = await ctx.people.names(
        settled.flatMap((row) => (row.changedBy ? [row.changedBy] : [])),
      );
      const frozenFunctional = settled.some(
        (row) => row.deliverable === "functional" && row.state === "frozen",
      );
      const counts = frozenFunctional
        ? await functionalContent(ctx, input.projectId, version, functional)
        : null;
      return {
        version: {
          number: formatVersion(version),
          state: version.state,
          signed: isSigned(version.state),
        },
        ...framing,
        deliverables: framing.deliverables.map((line) => {
          const row = settled.find((item) => item.deliverable === line.id);
          const measures: readonly DeliverableMeasure[] | undefined = states.get(line.id)?.measures;
          const counted = measures ? { ...line, measures: [...measures] } : line;
          return row
            ? {
                ...counted,
                changed: {
                  by: (row.changedBy && names.get(row.changedBy)) || null,
                  at: row.changedAt.toISOString(),
                  reason: row.reason,
                },
              }
            : counted;
        }),
        canManage,
        // Asked only when a sentence names them.
        client:
          framing.submittable ||
          frozenFunctional ||
          settled.some((row) => row.state === "dismissed")
            ? await clientOf(ctx, input.projectId)
            : null,
        toReview: elements.filter(
          (element) =>
            element.kind === "functional.feature" &&
            element.plannedVersionId === version.id &&
            Boolean((element.data as { toReview?: boolean }).toReview),
        ).length,
        functional: counts
          ? { groups: counts.groups, features: counts.features, criteria: counts.criteria }
          : null,
        toFrame:
          isSigned(version.state) || settled.some((row) => row.deliverable === "functional")
            ? []
            : elements
                .filter(
                  (element) =>
                    element.kind === "functional.feature" &&
                    element.plannedVersionId === version.id,
                )
                .map((element) => String((element.data as { id?: unknown }).id ?? ""))
                .filter((key) => key !== "")
                .sort((a, b) => a.localeCompare(b, "en", { numeric: true })),
      };
    },
  });
}

type State = "open" | "frozen" | "dismissed";

interface Change {
  readonly deliverable: FramingDeliverable;
  readonly version: VersionRow;
  readonly state: State;
}

/**
 * One change of a deliverable's state for a version that is not signed. It takes the Functional spec's lock, so that a
 * write to the spec is either in before a freeze or refused by it. `next` says the state asked for, or null when the
 * deliverable already is where the call would put it.
 */
function framingChange(
  spec: typeof freezeSpec | typeof reopenSpec | typeof dismissSpec | typeof restoreSpec,
  next: (change: Change, ctx: OperationContext, projectId: string) => Promise<State | null>,
) {
  return defineOperation({
    ...spec,
    async run({ input, ctx }) {
      await ctx.spec.lock("framing.error.busy");
      const versions = await readVersions(executorOf(ctx), input.projectId);
      const version = versionOf(versions, input.version, input.projectId);
      const number = formatVersion(version);
      if (isSigned(version.state)) {
        throw new Invalid({ key: "framing.error.signed", params: { version: number } });
      }
      const row = (await storedOf(ctx, version.id)).find(
        (item) => item.deliverable === input.deliverable,
      );
      const current: State = row?.state ?? "open";
      const { deliverable } = input;
      const state = await next({ deliverable, version, state: current }, ctx, input.projectId);
      if (state === null) return { version: number, deliverable, state: current, changed: false };
      const values = {
        state,
        changedBy: ctx.actor.kind === "system" ? null : ctx.actor.userId,
        changedAt: new Date(),
        reason: "reason" in input && state === "dismissed" ? (input.reason as string) : null,
      };
      await executorOf(ctx)
        .insert(versionDeliverables)
        .values({
          versionId: version.id,
          organizationId: ctx.organizationId,
          deliverable,
          ...values,
        })
        .onConflictDoUpdate({
          target: [versionDeliverables.versionId, versionDeliverables.deliverable],
          set: values,
        });
      // Sent when the change commits, to the agency's open screens (`/events`).
      await publish(executorOf(ctx), { type: "framing.changed", projectId: input.projectId });
      return { version: number, deliverable, state, changed: true };
    },
  });
}

/** A run going on would write into what is being frozen or set aside; one that stalled is failed for good. */
async function refuseWhileWriting(ctx: OperationContext, projectId: string): Promise<void> {
  const [run] = await ctx.db.select(functionalRuns, {
    where: { projectId },
    orderBy: [{ column: "createdAt", direction: "desc" }],
    limit: 1,
  });
  if (!run || !isRunning(run.status as RunStatus)) return;
  const seen = seenAs(run);
  if (isRunning(seen.status)) throw new Conflict({ key: "framing.error.writing" });
  await ctx.db.update(functionalRuns, { id: run.id }, { ...seen });
}

/**
 * The Design is ready to freeze for a version (KO-711) once the client validated the design system, the team (or the
 * client) validated the list of screens, and every screen planned for that version, set-aside ones left out, is
 * validated by the client: the four steps of `Comment se fait le Design`, the last one being the freeze. Read from the
 * spec's elements, without importing the module.
 */
async function refuseDesignNotReady(ctx: OperationContext, projectId: string, version: VersionRow) {
  const elements = await elementsOf(ctx, projectId, [
    "design.system",
    "design.screen-list",
    "design.screen",
  ]);
  const stateOf = (kind: string) =>
    (elements.find((element) => element.kind === kind)?.data as { state?: string } | undefined)
      ?.state;
  const screens = elements
    .filter(
      (element) => element.kind === "design.screen" && element.plannedVersionId === version.id,
    )
    .map((element) => element.data as { state?: string; dismissed?: unknown });
  const waiting = screens.filter((screen) => !screen.dismissed && screen.state !== "validated");
  const list = stateOf("design.screen-list");
  if (
    stateOf("design.system") !== "validated" ||
    (list !== "accepted" && list !== "validated") ||
    waiting.length > 0
  ) {
    throw new Invalid({
      key: "framing.error.designNotReady",
      params: { version: formatVersion(version), count: waiting.length },
    });
  }
}

/**
 * A deliverable framed by its module (KO-1302): freezing it needs at least one item for the version and nothing left to
 * review, and waits while Koklo writes it; setting it aside needs it empty. What it holds is read from the module's
 * `framing` participation, through the operations pipeline.
 */
async function participantState(
  ctx: OperationContext,
  participant: FramingParticipation,
  projectId: string,
  version: VersionRow,
): Promise<FramingState> {
  const state = await ctx.call<FramingState>(participant.state, {
    projectId,
    version: formatVersion(version),
  });
  if (state.writing) throw new Conflict({ key: "framing.error.writingDeliverable" });
  return state;
}

const framingChanges = (
  functional: boolean,
  design: boolean,
  participants: readonly FramingParticipation[],
): AnyOperation[] => {
  const participantOf = (deliverable: FramingDeliverable) =>
    participants.find((participant) => participant.deliverable === deliverable);
  return [
    framingChange(freezeSpec, async ({ deliverable, version, state }, ctx, projectId) => {
      const params = { version: formatVersion(version) };
      if (state === "frozen") return null;
      if (state === "dismissed") throw new Invalid({ key: "framing.error.dismissed", params });
      if (deliverable === "design" && design) {
        await refuseDesignNotReady(ctx, projectId, version);
        return "frozen";
      }
      const participant = participantOf(deliverable);
      if (participant) {
        const { items, toReview } = await participantState(ctx, participant, projectId, version);
        if (toReview > 0) {
          throw new Invalid({ key: "framing.error.toReview", params: { count: toReview } });
        }
        if (items === 0) throw new Invalid({ key: "framing.error.nothingInDeliverable", params });
        return "frozen";
      }
      // A deliverable no app writes yet (Security and Quality until sprint 15): there is nothing to freeze in it.
      if (deliverable !== "functional" || !functional) {
        throw new Invalid({ key: "framing.error.noContent" });
      }
      await refuseWhileWriting(ctx, projectId);
      const { features, toReview } = await functionalContent(ctx, projectId, version, functional);
      if (toReview > 0) {
        throw new Invalid({ key: "framing.error.toReview", params: { count: toReview } });
      }
      if (features === 0) throw new Invalid({ key: "framing.error.nothingToFreeze", params });
      return "frozen";
    }),
    framingChange(reopenSpec, async ({ state }) => (state === "frozen" ? "open" : null)),
    framingChange(dismissSpec, async ({ deliverable, version, state }, ctx, projectId) => {
      if (state === "dismissed") return null;
      const params = { version: formatVersion(version) };
      if (state === "frozen") throw new Invalid({ key: "framing.error.frozenFirst", params });
      const participant = participantOf(deliverable);
      if (participant) {
        const { items } = await participantState(ctx, participant, projectId, version);
        if (items > 0) {
          throw new Invalid({
            key: "framing.error.deliverableNotEmpty",
            params: { ...params, count: items },
          });
        }
        return "dismissed";
      }
      if (deliverable === "functional" && functional) {
        await refuseWhileWriting(ctx, projectId);
        const { features } = await functionalContent(ctx, projectId, version, functional);
        if (features > 0) {
          throw new Invalid({
            key: "framing.error.notEmpty",
            params: { ...params, count: features },
          });
        }
      }
      return "dismissed";
    }),
    framingChange(restoreSpec, async ({ state }) => (state === "dismissed" ? "open" : null)),
  ];
};

/**
 * The framing's operations (KO-402). The Functional spec and the Design keep their own rules here; every other
 * deliverable is framed through its module's `framing` participation (KO-1302).
 */
export const framingOperations = (
  api: ApiDeps,
  functional: boolean,
  design = false,
  modules: readonly AnyModule[] = [],
): AnyOperation[] => {
  const participants = framingParticipants(modules);
  return [
    framingOverview(api, functional, participants),
    ...framingChanges(functional, design, participants),
  ];
};
