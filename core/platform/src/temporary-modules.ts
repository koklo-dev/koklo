/**
 * The temporary modules (KO-019): what the hand-written routes did, now operations served on the three doors (ADR
 * 0005), until the real modules replace them. `functional` reads and writes a project's spec items (the minimal
 * Functional app), `settings` holds the organization's AI keys and its GitHub app. This file declares what they take
 * and give; the API implements `run` and declares the modules with these permissions.
 */
import { oc } from "@orpc/contract";
import { z } from "zod";
import type { CoreOperationsContract } from "./core-operations.ts";
import {
  AiKeyCheck,
  AiKeySaved,
  AiModelName,
  Entity,
  EntityData,
  GithubInstallation,
  GithubRepo,
  LlmCredential,
  LlmProvider,
  ProjectInput,
} from "./schemas.ts";
import type { VersionsContract } from "./versions.ts";

export const FUNCTIONAL_MODULE_ID = "functional";
export const SETTINGS_MODULE_ID = "settings";

/**
 * The spec kinds Functional owns. Its generic operations take any kind name on the wire but only touch these: the
 * kinds other modules declare (`idea-page`, `idea-version`) are read and written through that module's operations,
 * with its permissions and rules.
 */
export const FUNCTIONAL_KINDS = ["feature"] as const;

/** Read a project's spec items; write them (create, edit, delete). */
export const FUNCTIONAL_PERMISSIONS = ["functional.read", "functional.write"] as const;
/**
 * Read the organization's settings (the GitHub app); change them. `settings.manage` is for its AI keys (KO-104): try,
 * save, list (without their secret) and remove them.
 */
export const SETTINGS_PERMISSIONS = ["settings.read", "settings.write", "settings.manage"] as const;

type TemporaryPermission =
  | (typeof FUNCTIONAL_PERMISSIONS)[number]
  | (typeof SETTINGS_PERMISSIONS)[number];

/** What a temporary module's operation is, without its `run`: the API adds it (`defineOperation({ ...spec, run })`). */
export interface TemporaryOperationSpec<Input extends z.ZodType, Output extends z.ZodType> {
  readonly id: string;
  readonly summary: string;
  readonly permission: TemporaryPermission;
  readonly effect: "read" | "write";
  readonly input: Input;
  readonly output: Output;
}

const spec = <const Id extends string, Input extends z.ZodType, Output extends z.ZodType>(
  value: TemporaryOperationSpec<Input, Output> & { readonly id: Id },
) => value;

/** What a spec write returns: the item's key, its new version and the change number of the log. */
export const EntityWritten = z.object({
  key: z.string(),
  version: z.number().int(),
  changeId: z.number().int(),
});
export type EntityWritten = z.infer<typeof EntityWritten>;

const entityKind = z.string().min(1);

/** An AI key to try or save: the model and the address are optional (the compatible server needs both). */
const AiKeyInput = z.object({
  provider: LlmProvider,
  apiKey: z.string().trim().min(8).max(500),
  defaultModel: AiModelName.nullable().default(null),
  baseUrl: z.url().max(2048).nullable().default(null),
});

export const temporaryOperationSpecs = {
  functionalListEntities: spec({
    id: "functional.listEntities",
    summary:
      "Lists a project's spec items of one kind (e.g. feature), by key, each with its version and sync state, and the last change number to follow live changes from.",
    permission: "functional.read",
    effect: "read",
    input: ProjectInput.extend({ kind: entityKind }),
    output: z.object({ items: z.array(Entity), lastChangeId: z.number().int() }),
  }),
  functionalCreateEntity: spec({
    id: "functional.createEntity",
    summary:
      "Creates a spec item of one kind in a project; its key comes from its data. It reaches git with the next sync.",
    permission: "functional.write",
    effect: "write",
    input: ProjectInput.extend({ kind: entityKind, data: EntityData }),
    output: EntityWritten,
  }),
  functionalUpdateEntity: spec({
    id: "functional.updateEntity",
    summary:
      "Replaces a spec item's data, if it is still at `baseVersion`; otherwise refuses with a conflict, so nobody's edit is lost.",
    permission: "functional.write",
    effect: "write",
    input: ProjectInput.extend({
      kind: entityKind,
      key: z.string(),
      baseVersion: z.number().int(),
      data: EntityData,
    }),
    output: EntityWritten,
  }),
  functionalDeleteEntity: spec({
    id: "functional.deleteEntity",
    summary:
      "Deletes a spec item, if it is still at `baseVersion`; otherwise refuses with a conflict.",
    permission: "functional.write",
    effect: "write",
    input: ProjectInput.extend({
      kind: entityKind,
      key: z.string(),
      baseVersion: z.number().int(),
    }),
    output: EntityWritten,
  }),
  settingsListAiKeys: spec({
    id: "settings.listAiKeys",
    summary:
      "Lists the organization's AI provider keys: provider, last four characters, default model; never the key itself.",
    permission: "settings.manage",
    effect: "read",
    input: z.object({}).default({}),
    output: z.array(LlmCredential),
  }),
  settingsVerifyAiKey: spec({
    id: "settings.verifyAiKey",
    summary:
      "Tries an AI provider key with a test sentence, without saving it; answers with the model that wrote it, or a plain sentence saying why the key does not work.",
    permission: "settings.manage",
    effect: "read",
    input: AiKeyInput,
    output: AiKeyCheck,
  }),
  settingsSetAiKey: spec({
    id: "settings.setAiKey",
    summary:
      "Tries the key, then saves it for the organization, encrypted, replacing the previous one of that provider; a key that does not work is not saved. An OpenAI-compatible provider needs its base URL and a model.",
    permission: "settings.manage",
    effect: "write",
    input: AiKeyInput,
    output: AiKeySaved,
  }),
  settingsRemoveAiKey: spec({
    id: "settings.removeAiKey",
    summary: "Removes the organization's key for an AI provider.",
    permission: "settings.manage",
    effect: "write",
    input: z.object({ provider: LlmProvider }),
    output: z.object({ ok: z.literal(true) }),
  }),
  settingsGetGithub: spec({
    id: "settings.getGithub",
    summary:
      "Tells how projects reach git (the GitHub app or local repositories), whether the GitHub app is configured on the server, and the organization's installations of it.",
    permission: "settings.read",
    effect: "read",
    input: z.object({}).default({}),
    output: z.object({
      mode: z.enum(["github", "local"]),
      configured: z.boolean(),
      installations: z.array(GithubInstallation),
    }),
  }),
  settingsStartGithubInstall: spec({
    id: "settings.startGithubInstall",
    summary:
      "Gives the address where a person installs the GitHub app for the organization; it carries a signed state, usable once, bound to that person.",
    permission: "settings.write",
    effect: "write",
    input: z.object({}).default({}),
    output: z.object({ url: z.string() }),
  }),
  settingsListGithubRepos: spec({
    id: "settings.listGithubRepos",
    summary: "Lists the repositories one of the organization's GitHub app installations reaches.",
    permission: "settings.read",
    effect: "read",
    input: z.object({ installationId: z.number().int() }),
    output: z.array(GithubRepo),
  }),
} as const;

const contractOf = <Input extends z.ZodType, Output extends z.ZodType>(
  value: TemporaryOperationSpec<Input, Output>,
) => oc.input(value.input).output(value.output);

/** The screen door of the temporary modules, keyed like their routes (`/rpc/functional/listEntities`). */
export const temporaryModulesContract = {
  functional: {
    listEntities: contractOf(temporaryOperationSpecs.functionalListEntities),
    createEntity: contractOf(temporaryOperationSpecs.functionalCreateEntity),
    updateEntity: contractOf(temporaryOperationSpecs.functionalUpdateEntity),
    deleteEntity: contractOf(temporaryOperationSpecs.functionalDeleteEntity),
  },
  settings: {
    listAiKeys: contractOf(temporaryOperationSpecs.settingsListAiKeys),
    verifyAiKey: contractOf(temporaryOperationSpecs.settingsVerifyAiKey),
    setAiKey: contractOf(temporaryOperationSpecs.settingsSetAiKey),
    removeAiKey: contractOf(temporaryOperationSpecs.settingsRemoveAiKey),
    getGithub: contractOf(temporaryOperationSpecs.settingsGetGithub),
    startGithubInstall: contractOf(temporaryOperationSpecs.settingsStartGithubInstall),
    listGithubRepos: contractOf(temporaryOperationSpecs.settingsListGithubRepos),
  },
};
export type TemporaryModulesContract = typeof temporaryModulesContract;

/** Everything the screen calls under `/rpc`: the core's operations, the temporary modules' and the versions'. */
export type PlatformContract = CoreOperationsContract & TemporaryModulesContract & VersionsContract;
