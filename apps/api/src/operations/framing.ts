import { currentVersionOf, formatVersion, parseVersion, resolveVersion } from "@koklo/contract";
import { specEntities, versionDeliverables } from "@koklo/db";
import { deliverableKinds, type FramingDeliverable, framingOf, overviewSpec } from "@koklo/framing";
import { type AnyOperation, defineOperation, NotFound } from "@koklo/kit";
import { readVersions } from "@koklo/sync";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { ApiDeps } from "../deps.ts";

/**
 * `framing.overview` (KO-402): the deliverables of one version, from `version_deliverables` and each deliverable's
 * elements. The door has checked that the person reads the project and holds `framing.read` there.
 */
function framingOverview(api: ApiDeps, functional: boolean) {
  return defineOperation({
    ...overviewSpec,
    async run({ input, ctx }) {
      const versions = await readVersions(api.db, input.projectId);
      const asked = input.version === undefined ? undefined : parseVersion(input.version);
      const version =
        input.version === undefined
          ? // Every version signed: the latest one is what the project last framed.
            (currentVersionOf(versions) ?? versions.at(-1))
          : versions.find((row) => asked && formatVersion(row) === formatVersion(asked));
      if (!version)
        throw new NotFound({ message: `No such version of project ${input.projectId}` });
      const kinds = Object.entries(deliverableKinds(functional)) as [
        FramingDeliverable,
        readonly string[],
      ][];
      const [stored, elements] = await Promise.all([
        api.db
          .select({
            deliverable: versionDeliverables.deliverable,
            state: versionDeliverables.state,
          })
          .from(versionDeliverables)
          .where(
            and(
              eq(versionDeliverables.organizationId, ctx.organizationId),
              eq(versionDeliverables.versionId, version.id),
            ),
          ),
        api.db
          .select({
            kind: specEntities.kind,
            plannedVersionId: specEntities.plannedVersionId,
            retiredInVersionId: specEntities.retiredInVersionId,
          })
          .from(specEntities)
          .where(
            and(
              eq(specEntities.projectId, input.projectId),
              inArray(
                specEntities.kind,
                kinds.flatMap(([, list]) => list),
              ),
              isNull(specEntities.deletedAt),
            ),
          ),
      ]);
      const content = [
        ...resolveVersion(elements, versions, version.id),
        // A group is planned for no version: a Functional spec with groups and no feature yet is already in progress.
        ...elements.filter((element) => element.kind === "functional.group"),
      ];
      const started = new Set(
        kinds
          .filter(([, list]) => content.some((element) => list.includes(element.kind)))
          .map(([deliverable]) => deliverable),
      );
      return {
        version: { number: formatVersion(version), state: version.state },
        ...framingOf({ stored, started, versionState: version.state }),
      };
    },
  });
}

export const framingOperations = (api: ApiDeps, functional: boolean): AnyOperation[] => [
  framingOverview(api, functional),
];
