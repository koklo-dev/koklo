import {
  type App,
  type ClientAppDefinition,
  type ClientGroupDefinition,
  JOURNEY_STAGES,
  type JourneyStage,
  journeyEvent,
} from "./app.ts";
import { type AnyModule, defineModule } from "./module.ts";

/** A module's `clientGroup` and the module it comes from. */
export interface JoiningGroup {
  readonly module: string;
  readonly app: string;
  readonly group: ClientGroupDefinition;
}

/** The `clientGroup`s of these modules, with who declares them. */
export function clientGroupsOf(modules: readonly AnyModule[]): JoiningGroup[] {
  return modules.flatMap((module) =>
    (module.apps ?? []).flatMap((app) =>
      app.clientGroup ? [{ module: module.id, app: app.id, group: app.clientGroup }] : [],
    ),
  );
}

/**
 * What a Client space's desktop is made of (KO-306): for every app that declares a shared view (`apps[].client`), a module
 * with that one app in its client form. The shell then shows it like any other app: tile, left bar, window, and the
 * coming-up screen (KO-012) while the project has not reached the app's stage. Modules without a shared view give
 * nothing: a client never sees the agency's windows.
 *
 * The `clientGroup`s of these modules join the app they name (KO-507): their routes, their sidebar entries under their
 * header and their sidebar section are added to its client view, once `reached` says the project stands at their stage
 * or later. A group whose app is not among these modules, or whose stage is not reached, adds nothing.
 */
export function clientModulesOf(
  modules: readonly AnyModule[],
  reached: (stage: JourneyStage) => boolean = (stage) => stage === "idea",
): AnyModule[] {
  const groups = clientGroupsOf(modules).filter(({ group }) => reached(group.stage ?? "idea"));
  return modules.flatMap((module) =>
    (module.apps ?? []).flatMap((app) =>
      app.client
        ? [
            clientModuleOf(
              module,
              app,
              joined(
                app.client,
                groups.filter(({ group }) => group.joins === app.id),
              ),
            ),
          ]
        : [],
    ),
  );
}

/** A client view with the groups that join it, in the order of the modules. */
function joined(
  client: ClientAppDefinition,
  joining: readonly JoiningGroup[],
): ClientAppDefinition & Pick<App, "sections"> {
  if (joining.length === 0) return client;
  const groups = joining.map(({ group }) => group);
  const withPermission = <T extends { readonly permission?: string }>(
    item: T,
    group: ClientGroupDefinition,
  ): T => (group.permission && !item.permission ? { ...item, permission: group.permission } : item);
  const start = groups.find((group) => group.start)?.start;
  return {
    ...client,
    routes: [
      ...client.routes,
      ...groups.flatMap((group) => group.routes.map((route) => withPermission(route, group))),
    ],
    sidebar: [
      ...client.sidebar,
      ...groups.flatMap((group) =>
        group.sidebar.map((item) => withPermission({ ...item, group: group.label }, group)),
      ),
    ],
    sections: joining.flatMap(({ module, group }) =>
      group.section ? [{ id: module, load: group.section, group: group.label }] : [],
    ),
    ...(start ? { start } : {}),
  };
}

function clientModuleOf(
  module: AnyModule,
  app: App,
  client: ClientAppDefinition & Pick<App, "sections">,
): AnyModule {
  const stage = client.stage ?? "idea";
  const { waiting } = client;
  const { widgets: _widgets, apps: _apps, ...rest } = module;
  return defineModule({
    ...rest,
    color: client.color ?? module.color,
    apps: [
      {
        kind: "app",
        id: app.id,
        title: client.title,
        icon: client.icon,
        permission: client.permission ?? app.permission,
        ...(client.subtitle === undefined ? {} : { subtitle: client.subtitle }),
        routes: client.routes,
        sidebar: client.sidebar,
        ...(client.dynamicSidebar === true ? { dynamicSidebar: true } : {}),
        ...(client.sections && client.sections.length > 0 ? { sections: client.sections } : {}),
        ...(client.start === undefined ? {} : { start: client.start }),
        desktop: {
          page: "journey",
          ...(client.order === undefined ? {} : { order: client.order }),
        },
      },
    ],
    // An app of a later stage opens on the coming-up screen until the desktop says the stage was reached.
    availableWhen:
      stage !== "idea" && waiting
        ? {
            purpose: waiting.purpose,
            after: [{ event: journeyEvent(stage), need: waiting.need, stage: waiting.stage }],
          }
        : undefined,
  });
}

/** Whether a project that stands at `current` reached `stage`: that one or an earlier one. */
export const stageReached =
  (current: JourneyStage) =>
  (stage: JourneyStage): boolean =>
    JOURNEY_STAGES.indexOf(stage) <= JOURNEY_STAGES.indexOf(current);

/** The stage events that have happened once the project stands at `stage`: every earlier stage and that one. */
export function reachedJourneyEvents(stage: (typeof JOURNEY_STAGES)[number]): ReadonlySet<string> {
  return new Set(JOURNEY_STAGES.slice(0, JOURNEY_STAGES.indexOf(stage) + 1).map(journeyEvent));
}
