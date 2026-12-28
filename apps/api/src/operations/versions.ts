import {
  compareVersions,
  currentVersionOf,
  formatVersion,
  isSigned,
  parseVersion,
  VERSIONS_MODULE_ID,
  VERSIONS_PERMISSIONS,
  versionOperationSpecs,
} from "@koklo/contract";
import { projects, projectVersions } from "@koklo/db";
import {
  type AnyModule,
  Conflict,
  defineModule,
  defineOperation,
  Invalid,
  NotFound,
} from "@koklo/kit";
import { readVersions, type VersionRow, writeVersionsFile } from "@koklo/sync";
import { and, eq } from "drizzle-orm";
import type { ApiDeps } from "../deps.ts";
import { kitMessage } from "../messages.ts";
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

function versionsList(api: ApiDeps) {
  return defineOperation({
    ...versionOperationSpecs.list,
    async run({ input }) {
      const versions = await readVersions(api.db, input.projectId);
      const current = currentVersionOf(versions)?.id;
      return { versions: versions.map((row) => view(row, current)) };
    },
  });
}

/**
 * Opens a version at the Ideas stage (ADR 0003). The version, `versions.yaml` and its change commit together, then the
 * sync is asked for. The project row is locked, so two creations never take the same number.
 */
function versionsCreate(api: ApiDeps) {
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
        const highest = versions.at(-1);
        const number =
          input.number === undefined
            ? highest
              ? { major: highest.major, minor: highest.minor + 1, patch: 0 }
              : { major: 0, minor: 1, patch: 0 }
            : parseVersion(input.number);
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
