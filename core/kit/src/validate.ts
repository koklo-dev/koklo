/**
 * Startup validation of every manifest. The API (and the worker) call `validateModules` before serving anything:
 * a wrong manifest stops the process with the full list of readable issues, rather than failing on the first call.
 */
import type { z } from "zod";
import {
  clientChangeAnswerInput,
  clientChangesInput,
  clientChangesOutput,
  clientValidationProgressInput,
  clientValidationProgressOutput,
} from "./client-validation.ts";
import type { Connector } from "./connector.ts";
import { KitManifestError } from "./errors.ts";
import { framingDuplicateIssues, framingIssues } from "./framing.ts";
import {
  type ConnectorShape,
  connectorShape,
  type ModuleShape,
  moduleShape,
  shapeIssues,
} from "./manifest-schema.ts";
import type { AnyModule } from "./module.ts";
import {
  camelMemberIssue,
  colorIssue,
  duplicates,
  jobIdIssue,
  kebabCaseIssue,
  tableNameIssue,
} from "./naming.ts";
import type { AnyOperation } from "./operation.ts";
import { privacyIssues } from "./privacy.ts";
import { proposalIssues } from "./proposal.ts";
import { reviewDuplicateIssues, reviewIssues } from "./review.ts";
import { searchIssues } from "./search.ts";
import { seedStateIssues } from "./seed.ts";
import type { SpaceTemplate } from "./space.ts";
import {
  versionDiffInput,
  versionDiffOutput,
  versionRequestsInput,
  versionRequestsOutput,
} from "./version-changes.ts";

export interface ValidateModulesOptions {
  /** Ids of the enabled modules. Defaults to every given module. */
  readonly enabled?: Iterable<string>;
  readonly connectors?: readonly Connector[];
  /** Permissions declared by the core itself, e.g. `project.read`. */
  readonly corePermissions?: readonly string[];
  /** Known space templates; when given, a module made for an unknown template is an issue. */
  readonly templates?: readonly SpaceTemplate[];
}

export interface ValidatedModules {
  /** The enabled modules, in the given order. */
  readonly modules: readonly AnyModule[];
  readonly connectors: readonly Connector[];
  /** Every operation served: those of enabled modules, then those of connectors. */
  readonly operations: readonly AnyOperation[];
  /** Every known permission: core, enabled modules and connectors. */
  readonly permissions: readonly string[];
}

type Issue = string | undefined;

function compact(issues: readonly Issue[]): string[] {
  return issues.filter((issue): issue is string => issue !== undefined);
}

function duplicateIssues(owner: string, what: string, values: readonly string[]): string[] {
  return duplicates(values).map((value) => `${owner} declares ${what} ${value} more than once.`);
}

function permissionIssue(ownerKind: string, ownerId: string, permission: string): Issue {
  return camelMemberIssue("Permission", ownerId, permission, "read") === undefined
    ? undefined
    : `Permission ${permission} of ${ownerKind} ${ownerId} must be ${ownerId}.read, ${ownerId}.write or ${ownerId}.<action>.`;
}

function widgetIssues(owner: string, module: ModuleShape): Issue[] {
  return (module.widgets ?? []).flatMap((widget) => [
    kebabCaseIssue(`${owner}: widget id`, widget.id),
    widget.defaultSize === undefined || widget.sizes.includes(widget.defaultSize)
      ? undefined
      : `${owner}: widget ${widget.id} has default size ${widget.defaultSize}, which is not one of its sizes.`,
  ]);
}

/**
 * The shared view of an app (`apps[].client`, KO-306): its color is a color, its sidebar points at its own routes, and an
 * app of a later stage says what its coming-up screen tells.
 */
function clientViewIssues(
  owner: string,
  app: NonNullable<ModuleShape["apps"]>[number],
  module: ModuleShape,
): Issue[] {
  const view = app.client;
  if (view === undefined) return [];
  const label = `${owner}: app ${app.id} client view`;
  const attention = view.attention;
  const operation = attention && module.operations.find((op) => op.id === attention.operation);
  const message = view.koklo?.message;
  const messageOperation =
    message === undefined ? undefined : module.operations.find((op) => op.id === message);
  const routes = new Set(view.routes.map((route) => route.path));
  return [
    message !== undefined && messageOperation?.effect !== "irreversible"
      ? `${label}: koklo.message names ${message}, which must be an irreversible operation of the module.`
      : undefined,
    view.color === undefined ? undefined : colorIssue(label, view.color),
    attention && operation?.effect !== "read"
      ? `${label}: attention names ${attention.operation}, which must be a read operation of the module.`
      : undefined,
    attention && !module.permissions.includes(attention.permission)
      ? `${label}: attention permission ${attention.permission} must be one of the module's permissions.`
      : undefined,
    view.routes.length === 0 ? `${label} must have at least one route.` : undefined,
    ...view.sidebar
      .filter((item) => !routes.has(item.route))
      .map(
        (item) =>
          `${label}: sidebar entry ${item.id} points at ${item.route}, which is not one of its routes.`,
      ),
    ...duplicates(view.sidebar.map((item) => item.id)).map(
      (id) => `${label} declares sidebar entry ${id} more than once.`,
    ),
    ...duplicates(view.routes.map((route) => route.path)).map(
      (path) => `${label} declares the route ${path} more than once.`,
    ),
    (view.stage ?? "idea") !== "idea" && view.waiting === undefined
      ? `${label} is for the stage ${view.stage}: it must say what its coming-up screen tells with waiting: { purpose, need, stage }.`
      : undefined,
    (view.stage ?? "idea") === "idea" && view.waiting !== undefined
      ? `${label} is available from the start (stage idea): its waiting texts would never show, remove them or give it a later stage.`
      : undefined,
  ];
}

/**
 * A module's part of another app's client window (`apps[].clientGroup`, KO-507): its routes live under `/<module id>`,
 * its sidebar entries and its start page point at them, and what it asks of her is a read of the module.
 */
function clientGroupIssues(
  owner: string,
  app: NonNullable<ModuleShape["apps"]>[number],
  module: ModuleShape,
): Issue[] {
  const group = app.clientGroup;
  if (group === undefined) return [];
  const label = `${owner}: app ${app.id} client group`;
  const routes = new Set(group.routes.map((route) => route.path));
  const prefix = `/${module.id}`;
  const attentions = group.attention === undefined ? [] : [group.attention].flat();
  return [
    // The app it joins may come from a module that is not installed: the group then shows nowhere.
    kebabCaseIssue(`${label}: joined app`, group.joins),
    group.routes.length === 0 ? `${label} must have at least one route.` : undefined,
    ...group.routes
      .filter((route) => route.path !== prefix && !route.path.startsWith(`${prefix}/`))
      .map(
        (route) =>
          `${label}: route ${route.path} must start with ${prefix}, so it never meets the routes of the window it joins.`,
      ),
    ...group.sidebar
      .filter((item) => !routes.has(item.route))
      .map(
        (item) =>
          `${label}: sidebar entry ${item.id} points at ${item.route}, which is not one of its routes.`,
      ),
    group.start !== undefined && !routes.has(group.start)
      ? `${label}: start ${group.start} is not one of its routes.`
      : undefined,
    ...duplicates(group.routes.map((route) => route.path)).map(
      (path) => `${label} declares the route ${path} more than once.`,
    ),
    ...attentions.flatMap((attention) => [
      module.operations.find((op) => op.id === attention.operation)?.effect !== "read"
        ? `${label}: attention names ${attention.operation}, which must be a read operation of the module.`
        : undefined,
      !module.permissions.includes(attention.permission)
        ? `${label}: attention permission ${attention.permission} must be one of the module's permissions.`
        : undefined,
    ]),
  ];
}

/**
 * The read that says how far the client got (`validation`, KO-507) is the module's, with the Kit's schemas; so are the
 * read of her change requests and the answer to one (KO-508), which tells her and so is irreversible.
 */
function validationIssues(module: ModuleShape): string[] {
  const { validation } = module;
  if (validation === undefined) return [];
  const find = (id: string) => module.operations.find((item) => item.id === id);
  const missing = (id: string) =>
    `Module ${module.id} declares validation with ${id}, which is not one of its operations.`;
  const issues: string[] = [];
  const op = find(validation.progress);
  if (op === undefined) issues.push(missing(validation.progress));
  else if (
    op.effect !== "read" ||
    op.input !== clientValidationProgressInput ||
    op.output !== clientValidationProgressOutput
  ) {
    issues.push(
      `Operation ${op.id} must be a read with clientValidationProgressInput and clientValidationProgressOutput of the Kit.`,
    );
  }
  if (validation.changes !== undefined) {
    const changes = find(validation.changes);
    if (changes === undefined) issues.push(missing(validation.changes));
    else if (
      changes.effect !== "read" ||
      changes.input !== clientChangesInput ||
      changes.output !== clientChangesOutput
    ) {
      issues.push(
        `Operation ${changes.id} must be a read with clientChangesInput and clientChangesOutput of the Kit.`,
      );
    }
  }
  if (validation.answerChange !== undefined) {
    const answer = find(validation.answerChange);
    if (answer === undefined) issues.push(missing(validation.answerChange));
    else if (answer.effect !== "irreversible" || answer.input !== clientChangeAnswerInput) {
      issues.push(
        `Operation ${answer.id} must be irreversible (it tells the client) with clientChangeAnswerInput of the Kit.`,
      );
    }
  }
  if ((validation.changes === undefined) !== (validation.answerChange === undefined)) {
    issues.push(
      `Module ${module.id} declares validation changes and answerChange together: a change the team reads, it answers.`,
    );
  }
  return issues;
}

/**
 * The module's part of the changes of a version (`versionChanges`, KO-607): reads of the module, with the Kit's schemas,
 * so `versions.diff` and `versions.elements` read every deliverable alike.
 */
function versionChangesIssues(module: ModuleShape): string[] {
  const { versionChanges } = module;
  if (versionChanges === undefined) return [];
  const find = (id: string) => module.operations.find((item) => item.id === id);
  const missing = (id: string) =>
    `Module ${module.id} declares versionChanges with ${id}, which is not one of its operations.`;
  const issues: string[] = [];
  const diff = find(versionChanges.diff);
  if (diff === undefined) issues.push(missing(versionChanges.diff));
  else if (
    diff.effect !== "read" ||
    diff.input !== versionDiffInput ||
    diff.output !== versionDiffOutput
  ) {
    issues.push(
      `Operation ${diff.id} must be a read with versionDiffInput and versionDiffOutput of the Kit.`,
    );
  }
  if (versionChanges.requested !== undefined) {
    const requested = find(versionChanges.requested);
    if (requested === undefined) issues.push(missing(versionChanges.requested));
    else if (
      requested.effect !== "read" ||
      requested.input !== versionRequestsInput ||
      requested.output !== versionRequestsOutput
    ) {
      issues.push(
        `Operation ${requested.id} must be a read with versionRequestsInput and versionRequestsOutput of the Kit.`,
      );
    }
  }
  return issues;
}

/**
 * A module's shared view is one app: its stage and its coming-up screen belong to the module, so two apps of one module
 * cannot each be a tile of her desktop with a stage of their own (`clientModulesOf` would make two modules of one id).
 */
function clientAppsIssues(owner: string, module: ModuleShape): Issue[] {
  const shared = (module.apps ?? []).filter((app) => app.client !== undefined);
  return shared.length > 1
    ? [
        `${owner}: apps ${shared.map((app) => app.id).join(", ")} all declare a client view; a module shares one app with the client side, give the others their own module.`,
      ]
    : [];
}

function requiresIssues(owner: string, module: ModuleShape): Issue[] {
  return (module.requires ?? []).map((required) =>
    required === module.id
      ? `${owner} cannot require itself.`
      : kebabCaseIssue(`${owner}: required module`, required),
  );
}

function namingIssues(owner: string, module: ModuleShape): Issue[] {
  const { id } = module;
  return [
    kebabCaseIssue("Module id", id),
    colorIssue(owner, module.color),
    ...module.spaces.map((space) => kebabCaseIssue(`${owner}: space template`, space)),
    ...module.permissions.map((permission) => permissionIssue("module", id, permission)),
    ...module.operations.map((op) => camelMemberIssue("Operation", id, op.id, "move")),
    ...Object.keys(module.events ?? {}).map((event) =>
      camelMemberIssue("Event", id, event, "moved"),
    ),
    ...(module.jobs ?? []).map((job) => jobIdIssue(id, job.id)),
    ...(module.subscriptions ?? []).map((sub) =>
      jobIdIssue(id, sub.id, "Subscription", "close-on-signature"),
    ),
    ...(module.tables ?? []).map((table) => tableNameIssue(id, table.name)),
    ...(module.apps ?? []).map((app) => kebabCaseIssue(`${owner}: app id`, app.id)),
    ...(module.apps ?? []).flatMap((app) =>
      app.color === undefined ? [] : [colorIssue(`${owner}: app ${app.id}`, app.color)],
    ),
    ...(module.apps ?? []).flatMap((app) =>
      (app.folder ?? []).map((color) => colorIssue(`${owner}: app ${app.id} folder`, color)),
    ),
    ...(module.apps ?? []).flatMap((app) => clientViewIssues(owner, app, module)),
    ...(module.apps ?? []).flatMap((app) => clientGroupIssues(owner, app, module)),
    ...clientAppsIssues(owner, module),
    ...widgetIssues(owner, module),
    ...requiresIssues(owner, module),
    ...(module.clientOnly ?? [])
      .filter((permission) => !module.permissions.includes(permission))
      .map(
        (permission) =>
          `${owner}: clientOnly permission ${permission} must be one of its own permissions.`,
      ),
  ];
}

function moduleIssues(module: ModuleShape): string[] {
  const owner = `Module ${module.id}`;
  return [
    ...compact(namingIssues(owner, module)),
    ...duplicateIssues(owner, "permission", module.permissions),
    ...duplicateIssues(owner, "space template", module.spaces),
    ...duplicateIssues(
      owner,
      "app",
      (module.apps ?? []).map((app) => app.id),
    ),
    ...duplicateIssues(
      owner,
      "widget",
      (module.widgets ?? []).map((widget) => widget.id),
    ),
    ...duplicateIssues(
      owner,
      "job",
      (module.jobs ?? []).map((job) => job.id),
    ),
    ...duplicateIssues(
      owner,
      "table",
      (module.tables ?? []).map((table) => table.name),
    ),
    ...duplicateIssues(
      owner,
      "subscription",
      (module.subscriptions ?? []).map((sub) => sub.id),
    ),
    ...unloggedWriteIssues(module.operations),
    ...searchIssues(module),
    ...reviewIssues(module),
    ...framingIssues(module),
    ...validationIssues(module),
    ...versionChangesIssues(module),
    ...proposalIssues(module),
    ...privacyIssues(module),
    ...((module.tables ?? []).length > 0 && module.migrations === undefined
      ? [
          `${owner} declares tables: it must give its migrations folder, migrations: new URL("./src/db/migrations/", import.meta.url).`,
        ]
      : []),
  ];
}

/** Every write leaves a log entry whose message the module provides (ADR 0005, KO-007). */
function unloggedWriteIssues(operations: ModuleShape["operations"]): string[] {
  return operations
    .filter((op) => op.effect !== "read" && op.log === undefined)
    .map(
      (op) =>
        `Operation ${op.id} changes data: it must give its activity log message with log({ input, output }).`,
    );
}

function connectorIssues(connector: ConnectorShape): string[] {
  const { id } = connector;
  const owner = `Connector ${id}`;
  return [
    ...compact([
      kebabCaseIssue("Connector id", id),
      ...connector.permissions.map((permission) => permissionIssue("connector", id, permission)),
      ...connector.operations.map((op) => camelMemberIssue("Operation", id, op.id, "list")),
      ...(connector.webhooks ?? []).map((hook) => kebabCaseIssue(`${owner}: webhook`, hook.id)),
    ]),
    ...unloggedWriteIssues(connector.operations),
    ...duplicateIssues(owner, "permission", connector.permissions),
    ...duplicateIssues(
      owner,
      "webhook",
      (connector.webhooks ?? []).map((hook) => hook.id),
    ),
  ];
}

function idOf(value: unknown): string | undefined {
  const id = (value as { id?: unknown } | null)?.id;
  return typeof id === "string" ? id : undefined;
}

interface Parsed<T> {
  readonly valid: T[];
  readonly issues: string[];
}

function parseAll<T>(
  values: readonly unknown[],
  label: string,
  parse: (value: unknown) => z.ZodSafeParseResult<T>,
  check: (value: T) => string[],
): Parsed<T> {
  const valid: T[] = [];
  const issues: string[] = [];
  values.forEach((value, index) => {
    const result = parse(value);
    if (result.success) {
      valid.push(result.data);
      issues.push(...check(result.data));
      return;
    }
    issues.push(...shapeIssues(`${label} ${idOf(value) ?? `#${index}`}`, result.error));
  });
  return { valid, issues };
}

function enabledIssues(
  modules: readonly ModuleShape[],
  installed: ReadonlySet<string>,
  enabled: ReadonlySet<string>,
): string[] {
  const unknown = [...enabled]
    .filter((id) => !installed.has(id))
    .map((id) => `Enabled module ${id} is not installed.`);
  const missing = modules
    .filter((module) => enabled.has(module.id))
    .flatMap((module) =>
      (module.requires ?? [])
        .filter((required) => required !== module.id && !enabled.has(required))
        .map((required) =>
          installed.has(required)
            ? `Module ${module.id} requires ${required}, which is disabled.`
            : `Module ${module.id} requires ${required}, which is not installed.`,
        ),
    );
  return [...unknown, ...missing];
}

type PermissionUse = readonly [label: string, permission: string];

function appPermissionUses(moduleId: string, app: NonNullable<ModuleShape["apps"]>[number]) {
  const label = `App ${moduleId}/${app.id}`;
  const views = [
    app,
    ...(app.client ? [app.client] : []),
    ...(app.clientGroup ? [app.clientGroup] : []),
  ];
  const items = views.flatMap((view) => [...view.routes, ...view.sidebar]);
  return [
    app.permission,
    ...(app.client?.permission === undefined ? [] : [app.client.permission]),
    ...(app.clientGroup?.permission === undefined ? [] : [app.clientGroup.permission]),
    ...items.flatMap((item) => item.permission ?? []),
  ].map((permission): PermissionUse => [label, permission]);
}

/** Every place a manifest names a permission, with a label for the error message. */
function permissionUses(module: ModuleShape): PermissionUse[] {
  return [
    ...module.operations.map((op): PermissionUse => [`Operation ${op.id}`, op.permission]),
    ...(module.apps ?? []).flatMap((app) => appPermissionUses(module.id, app)),
    ...(module.widgets ?? []).flatMap((widget) =>
      widget.permissions.map(
        (permission): PermissionUse => [`Widget ${module.id}/${widget.id}`, permission],
      ),
    ),
  ];
}

function unknownPermissionIssues(
  uses: readonly PermissionUse[],
  known: ReadonlySet<string>,
): string[] {
  return uses
    .filter(([, permission]) => !known.has(permission))
    .map(
      ([label, permission]) =>
        `${label} needs permission ${permission}, which no enabled module declares.`,
    );
}

function crossIssues(
  modules: readonly ModuleShape[],
  connectors: readonly ConnectorShape[],
  operations: readonly { id: string }[],
): string[] {
  return [
    ...duplicates(modules.map((module) => module.id)).map(
      (id) => `Module ${id} is declared more than once.`,
    ),
    ...duplicates(connectors.map((connector) => connector.id)).map(
      (id) => `Connector ${id} is declared more than once.`,
    ),
    ...modules
      .filter((module) => connectors.some((connector) => connector.id === module.id))
      .map((module) => `Module ${module.id} and connector ${module.id} share the same id.`),
    ...duplicates(operations.map((op) => op.id)).map(
      (id) => `Operation ${id} is declared more than once.`,
    ),
  ];
}

/**
 * A subscription to an event nobody declares would silently never run. An optional one may listen to a module that is
 * not installed, never to an event its installed module does not declare.
 */
function unknownEventIssues(modules: readonly ModuleShape[]): string[] {
  const declared = new Set(modules.flatMap((module) => Object.keys(module.events ?? {})));
  const installed = new Set(modules.map((module) => module.id));
  const dormant = (sub: { event: string; optional?: boolean | undefined }) =>
    sub.optional === true && !installed.has(sub.event.split(".")[0] ?? "");
  return modules.flatMap((module) =>
    (module.subscriptions ?? [])
      .filter((sub) => !declared.has(sub.event) && !dormant(sub))
      .map(
        (sub) =>
          `Subscription ${sub.id} listens to ${sub.event}, which no installed module declares.`,
      ),
  );
}

/**
 * A coming-up screen must point somewhere real: each step's event is declared by an installed module, and its button
 * opens an installed app (KO-012).
 */
function availabilityIssues(modules: readonly ModuleShape[]): string[] {
  const declared = new Set(modules.flatMap((module) => Object.keys(module.events ?? {})));
  const apps = new Set(
    modules.flatMap((module) =>
      (module.apps ?? []).map((app) =>
        app.id === module.id ? module.id : `${module.id}.${app.id}`,
      ),
    ),
  );
  return modules.flatMap((module) =>
    (module.availableWhen?.after ?? []).flatMap((step) => [
      ...(step.unlockedBy !== undefined && step.action === undefined
        ? [`Module ${module.id} points to app ${step.unlockedBy} without the text of its button.`]
        : []),
      ...(declared.has(step.event)
        ? []
        : [
            `Module ${module.id} is available after ${step.event}, which no installed module declares.`,
          ]),
      ...(step.unlockedBy === undefined || apps.has(step.unlockedBy)
        ? []
        : [
            `Module ${module.id} points to app ${step.unlockedBy} to unlock it, which no installed module has.`,
          ]),
    ]),
  );
}

function templateIssues(
  modules: readonly ModuleShape[],
  templates: readonly SpaceTemplate[] | undefined,
): string[] {
  if (templates === undefined) return [];
  const known = new Set(templates.map((template) => template.id));
  return modules.flatMap((module) =>
    module.spaces
      .filter((space) => !known.has(space))
      .map(
        (space) => `Module ${module.id} is made for space template ${space}, which does not exist.`,
      ),
  );
}

interface Analysis {
  readonly issues: string[];
  readonly enabledIds: ReadonlySet<string>;
  readonly permissions: readonly string[];
}

function analyse(modules: readonly AnyModule[], options: ValidateModulesOptions): Analysis {
  const parsedModules = parseAll(modules, "Module", (v) => moduleShape.safeParse(v), moduleIssues);
  const parsedConnectors = parseAll(
    options.connectors ?? [],
    "Connector",
    (v) => connectorShape.safeParse(v),
    connectorIssues,
  );
  // Ids of malformed manifests count as installed, so their shape issues are not repeated as missing modules.
  const installed = new Set(modules.map(idOf).filter((id) => id !== undefined));
  const enabled = new Set(options.enabled ?? installed);
  const enabledModules = parsedModules.valid.filter((module) => enabled.has(module.id));
  const connectors = parsedConnectors.valid;
  const owners = [...enabledModules, ...connectors];
  const permissions = [
    ...new Set([
      ...(options.corePermissions ?? []),
      ...owners.flatMap((owner) => owner.permissions),
    ]),
  ];
  const uses = [
    ...enabledModules.flatMap(permissionUses),
    ...connectors.flatMap((connector) =>
      connector.operations.map((op): PermissionUse => [`Operation ${op.id}`, op.permission]),
    ),
  ];
  const issues = [
    ...parsedModules.issues,
    ...parsedConnectors.issues,
    ...crossIssues(
      parsedModules.valid,
      connectors,
      owners.flatMap((owner) => owner.operations),
    ),
    ...enabledIssues(parsedModules.valid, installed, enabled),
    ...reviewDuplicateIssues(enabledModules),
    ...framingDuplicateIssues(enabledModules),
    ...templateIssues(enabledModules, options.templates),
    ...unknownEventIssues(parsedModules.valid),
    ...availabilityIssues(parsedModules.valid),
    ...unknownPermissionIssues(uses, new Set(permissions)),
    ...seedStateIssues(
      modules.filter((module) => enabledModules.some((valid) => valid.id === module.id)),
    ),
  ];
  return { issues, enabledIds: enabled, permissions };
}

/** Every readable issue of the given manifests; empty when they are all valid. */
export function manifestIssues(
  modules: readonly AnyModule[],
  options: ValidateModulesOptions = {},
): string[] {
  return analyse(modules, options).issues;
}

/**
 * Validates all manifests together (shape, naming, permissions, `requires`) and returns what the platform serves.
 * Throws a `KitManifestError` listing every issue: the process must not start with an invalid manifest.
 */
export function validateModules(
  modules: readonly AnyModule[],
  options: ValidateModulesOptions = {},
): ValidatedModules {
  const { issues, enabledIds, permissions } = analyse(modules, options);
  if (issues.length > 0) throw new KitManifestError(issues);
  const connectors = options.connectors ?? [];
  const enabledModules = modules.filter((module) => enabledIds.has(module.id));
  return {
    modules: enabledModules,
    connectors,
    operations: [...enabledModules, ...connectors].flatMap((owner) => owner.operations),
    permissions,
  };
}
