import {
  type AiKeyCheck,
  FUNCTIONAL_KINDS,
  FUNCTIONAL_MODULE_ID,
  FUNCTIONAL_PERMISSIONS,
  type LlmProvider,
  SETTINGS_MODULE_ID,
  SETTINGS_PERMISSIONS,
  temporaryOperationSpecs,
} from "@koklo/contract";
import { githubInstallations, specChanges, specEntities, verifications } from "@koklo/db";
import {
  type AnyModule,
  Conflict,
  defineModule,
  defineOperation,
  Invalid,
  NotFound,
  type OperationContext,
} from "@koklo/kit";
import { checkAiKey } from "@koklo/llm";
import {
  EntityExistsError,
  EntityNotFoundError,
  InvalidEntityError,
  VersionConflictError,
  type WriteInput,
  writeEntity,
} from "@koklo/sync";
import { and, asc, eq, inArray, isNull, max } from "drizzle-orm";
import type { ApiDeps } from "../deps.ts";
import { createStateSigner } from "../github-app.ts";
import {
  InvalidCredentialError,
  listCredentials,
  removeCredential,
  setCredential,
} from "../llm-credentials.ts";
import { kitMessage } from "../messages.ts";
import { installationOf, personOf } from "./projects.ts";

/** What the temporary modules' operations reach besides the scoped `ctx.db`: the API's database and services. */
export interface PortedOperationsDeps {
  readonly api: ApiDeps;
  /** Signs the GitHub app's installation state (`settings.startGithubInstall`). */
  readonly authSecret: string;
}

type Write =
  | { readonly op: "create"; readonly kind: string; readonly data: unknown }
  | {
      readonly op: "update";
      readonly kind: string;
      readonly key: string;
      readonly baseVersion: number;
      readonly data: unknown;
    }
  | {
      readonly op: "delete";
      readonly kind: string;
      readonly key: string;
      readonly baseVersion: number;
    };

/** Only the kinds Functional owns: any other kind belongs to a module whose operations carry its own rules. */
function ownKind(kind: string): void {
  if (!(FUNCTIONAL_KINDS as readonly string[]).includes(kind)) {
    throw new Invalid({ key: "kit.error.unknownKind", params: { kind } });
  }
}

/** One spec write, committed on its own (then the sync is asked for), with the sync's errors as Kit errors. */
async function writeSpec(
  { api }: PortedOperationsDeps,
  ctx: OperationContext,
  projectId: string,
  write: Write,
) {
  ownKind(write.kind);
  if (!api.codecs.has(write.kind)) {
    throw new Invalid({ key: "kit.error.unknownKind", params: { kind: write.kind } });
  }
  const author = await personOf(api, ctx);
  try {
    const result = await writeEntity(api.db, api.codecs, {
      ...write,
      projectId,
      author,
    } as WriteInput);
    await api.requestSync(projectId);
    return { key: result.key, version: result.version, changeId: result.changeId };
  } catch (error) {
    if (error instanceof VersionConflictError) {
      // The screen reloads the item to show both versions side by side.
      throw new Conflict({
        key: "kit.error.editedMeanwhile",
        params: { version: error.current.version },
      });
    }
    if (error instanceof EntityNotFoundError) throw new NotFound();
    if (error instanceof EntityExistsError) throw new Conflict({ key: "kit.error.alreadyExists" });
    if (error instanceof InvalidEntityError) {
      throw new Invalid({ key: "kit.error.invalidEntity", params: { reason: error.message } });
    }
    throw error;
  }
}

/** A project's spec items of one kind, with their sync state, and the change number to follow live changes from. */
function listEntities({ api }: PortedOperationsDeps) {
  return defineOperation({
    ...temporaryOperationSpecs.functionalListEntities,
    async run({ input }) {
      ownKind(input.kind);
      const { db } = api;
      // The last change number is read BEFORE the items: the event stream resumes from it, so nothing that happens
      // between the two reads is lost (at worst received twice, which changes nothing).
      const [last] = await db
        .select({ id: max(specChanges.id) })
        .from(specChanges)
        .where(eq(specChanges.projectId, input.projectId));
      const rows = await db
        .select()
        .from(specEntities)
        .where(
          and(
            eq(specEntities.projectId, input.projectId),
            eq(specEntities.kind, input.kind),
            isNull(specEntities.deletedAt),
          ),
        )
        .orderBy(asc(specEntities.key));
      const open =
        rows.length === 0
          ? []
          : await db
              .selectDistinct({ entityId: specChanges.entityId, sync: specChanges.sync })
              .from(specChanges)
              .where(
                and(
                  inArray(
                    specChanges.entityId,
                    rows.map((row) => row.id),
                  ),
                  inArray(specChanges.sync, ["pending", "conflict"]),
                ),
              );
      const stateOf = new Map<string, "pending" | "conflict">();
      for (const row of open) {
        if (row.sync === "conflict" || !stateOf.has(row.entityId))
          stateOf.set(row.entityId, row.sync as "pending" | "conflict");
      }
      return {
        lastChangeId: last?.id ?? 0,
        items: rows.map((row) => ({
          key: row.key,
          kind: row.kind,
          version: row.version,
          data: row.data,
          sync: stateOf.get(row.id) ?? ("synced" as const),
          updatedAt: row.updatedAt.toISOString(),
        })),
      };
    },
  });
}

function functionalOperations(deps: PortedOperationsDeps) {
  const create = defineOperation({
    ...temporaryOperationSpecs.functionalCreateEntity,
    run: ({ input, ctx }) =>
      writeSpec(deps, ctx, input.projectId, { op: "create", kind: input.kind, data: input.data }),
    log: ({ output }) => kitMessage("kit.log.entityCreated", { item: output.key }),
  });
  const update = defineOperation({
    ...temporaryOperationSpecs.functionalUpdateEntity,
    run: ({ input, ctx }) =>
      writeSpec(deps, ctx, input.projectId, {
        op: "update",
        kind: input.kind,
        key: input.key,
        baseVersion: input.baseVersion,
        data: input.data,
      }),
    log: ({ output }) => kitMessage("kit.log.entityUpdated", { item: output.key }),
  });
  const remove = defineOperation({
    ...temporaryOperationSpecs.functionalDeleteEntity,
    run: ({ input, ctx }) =>
      writeSpec(deps, ctx, input.projectId, {
        op: "delete",
        kind: input.kind,
        key: input.key,
        baseVersion: input.baseVersion,
      }),
    log: ({ output }) => kitMessage("kit.log.entityDeleted", { item: output.key }),
  });
  return [listEntities(deps), create, update, remove];
}

/**
 * The organization's AI keys (KO-104). A key is tried with one bounded call to the provider (`checkAiKey`: one attempt,
 * a deadline, no redirect, the answer capped), and the provider's own words never come out: the check gives a reason
 * from a closed list and `ctx.t` turns it into a plain sentence in the reader's language. The key is held in memory
 * for the length of the call, never logged, and never returned: the screens only get its last four characters.
 */
function aiKeyOperations({ api }: PortedOperationsDeps) {
  const check = api.aiKeyCheck ?? checkAiKey;

  /** Tries the key; a refusal is an answer, not an error, so the screen can show it where the person typed. */
  const tryKey = async (
    input: {
      provider: LlmProvider;
      apiKey: string;
      defaultModel: string | null;
      baseUrl: string | null;
    },
    ctx: OperationContext,
  ): Promise<AiKeyCheck> => {
    const result = await check({
      provider: input.provider,
      apiKey: input.apiKey,
      model: input.defaultModel,
      baseUrl: input.baseUrl,
    });
    if (result.ok) return result;
    return {
      ok: false,
      reason: result.reason,
      message: ctx.t(`kit.aiKey.${camel(result.reason)}`, {
        provider: ctx.t(`kit.aiProvider.${camel(input.provider)}`),
      }),
    };
  };

  const listAiKeys = defineOperation({
    ...temporaryOperationSpecs.settingsListAiKeys,
    run: ({ ctx }) => listCredentials(api.db, ctx.organizationId),
  });

  const verifyAiKey = defineOperation({
    ...temporaryOperationSpecs.settingsVerifyAiKey,
    run: ({ input, ctx }) => tryKey(input, ctx),
  });

  const setAiKey = defineOperation({
    ...temporaryOperationSpecs.settingsSetAiKey,
    // The provider call (up to 15 s) runs before the transaction opens, so no pooled connection waits on a network.
    async prepare({ input, ctx }) {
      if (!api.cipher) throw new Invalid({ key: "kit.error.encryptionUnavailable" });
      // A key that does not work is not saved: the previous one, if any, stays.
      return tryKey(input, ctx);
    },
    async run({ input, ctx, prepared }) {
      const checked = prepared as AiKeyCheck;
      if (!checked.ok) return checked;
      if (!api.cipher) throw new Invalid({ key: "kit.error.encryptionUnavailable" });
      const person = await personOf(api, ctx);
      try {
        const credential = await setCredential(api.db, api.cipher, {
          ...input,
          organizationId: ctx.organizationId,
          userId: person.id,
          allowInsecureBaseUrl: api.gitMode === "local",
        });
        return { ok: true as const, model: checked.model, sentence: checked.sentence, credential };
      } catch (error) {
        if (error instanceof InvalidCredentialError) {
          throw new Invalid({ key: error.key });
        }
        throw error;
      }
    },
    // A refused key changed nothing, so it says nothing: never "saved".
    log: ({ input, output }) =>
      output.ok ? kitMessage("kit.log.llmKeySaved", { provider: input.provider }) : null,
  });

  const removeAiKey = defineOperation({
    ...temporaryOperationSpecs.settingsRemoveAiKey,
    async run({ input, ctx }) {
      await removeCredential(api.db, ctx.organizationId, input.provider);
      return { ok: true as const };
    },
    log: ({ input }) => kitMessage("kit.log.llmKeyRemoved", { provider: input.provider }),
  });

  return [listAiKeys, verifyAiKey, setAiKey, removeAiKey];
}

function githubOperations({ api, authSecret }: PortedOperationsDeps) {
  const getGithub = defineOperation({
    ...temporaryOperationSpecs.settingsGetGithub,
    async run({ ctx }) {
      const rows = await api.db
        .select()
        .from(githubInstallations)
        .where(
          and(
            eq(githubInstallations.organizationId, ctx.organizationId),
            isNull(githubInstallations.suspendedAt),
          ),
        )
        .orderBy(asc(githubInstallations.accountLogin));
      return {
        mode: api.gitMode,
        configured: api.github !== undefined,
        installations: rows.map((row) => ({
          installationId: row.installationId,
          accountLogin: row.accountLogin,
          accountType: row.accountType,
          tokenExpiredAt: row.tokenExpiredAt?.toISOString() ?? null,
        })),
      };
    },
  });

  /** The state is bound to the person (an agent gets its person's), and used once by GitHub's return. */
  const startGithubInstall = defineOperation({
    ...temporaryOperationSpecs.settingsStartGithubInstall,
    async run({ ctx }) {
      if (!api.github) throw new Invalid({ key: "kit.error.githubNotConfigured" });
      const person = await personOf(api, ctx);
      const claim = createStateSigner(authSecret).issue({
        userId: person.id,
        organizationId: ctx.organizationId,
      });
      await api.db.insert(verifications).values({
        id: claim.nonce,
        identifier: "github-install",
        value: `${claim.userId}:${claim.organizationId}`,
        expiresAt: new Date(claim.exp),
      });
      return { url: api.github.installUrl(claim.state) };
    },
    log: () => kitMessage("kit.log.githubInstallStarted"),
  });

  const listGithubRepos = defineOperation({
    ...temporaryOperationSpecs.settingsListGithubRepos,
    async run({ input, ctx }) {
      const installation = await installationOf(api, ctx.organizationId, input.installationId);
      if (!installation || !api.github) throw new NotFound();
      return api.github.listRepos(input.installationId);
    },
  });

  return [getGithub, startGithubInstall, listGithubRepos];
}

/**
 * The temporary modules (KO-019): the minimal Functional app's spec items and the organization's settings, ported
 * from the hand-written routes. Their permissions (`functional.read|write`, `settings.read|write`) go through `can`
 * like any module's, so `functional` follows the modules enabled in the project's space. Their operations read core
 * tables through the API, so the platform registers them as its own; the real `modules/functional` and
 * `modules/settings` replace them.
 */
export function temporaryModules(deps: PortedOperationsDeps): readonly AnyModule[] {
  return [
    defineModule({
      id: FUNCTIONAL_MODULE_ID,
      name: "Functional",
      color: "#1e40af",
      spaces: ["product", "client"],
      permissions: [...FUNCTIONAL_PERMISSIONS],
      operations: functionalOperations(deps),
      entities: FUNCTIONAL_KINDS.map((kind) => ({ kind })),
    }),
    defineModule({
      id: SETTINGS_MODULE_ID,
      name: "Settings",
      color: "#5b6472",
      spaces: ["product"],
      permissions: [...SETTINGS_PERMISSIONS],
      operations: [...aiKeyOperations(deps), ...githubOperations(deps)],
    }),
  ];
}

/** `rate_limited` -> `rateLimited`: message keys are camelCase. */
function camel(id: string): string {
  return id.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}
