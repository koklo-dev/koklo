import { type App, type ClientAppDefinition, JOURNEY_STAGES, journeyEvent } from "./app.ts";
import { type AnyModule, defineModule } from "./module.ts";

/**
 * What a Client space's desktop is made of (KO-306): for every app that declares a shared view (`apps[].client`), a module
 * with that one app in its client form. The shell then shows it like any other app: tile, left bar, window, and the
 * coming-up screen (KO-012) while the project has not reached the app's stage. Modules without a shared view give
 * nothing: a client never sees the agency's windows.
 */
export function clientModulesOf(modules: readonly AnyModule[]): AnyModule[] {
  return modules.flatMap((module) =>
    (module.apps ?? []).flatMap((app) =>
      app.client ? [clientModuleOf(module, app, app.client)] : [],
    ),
  );
}

function clientModuleOf(module: AnyModule, app: App, client: ClientAppDefinition): AnyModule {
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

/** The stage events that have happened once the project stands at `stage`: every earlier stage and that one. */
export function reachedJourneyEvents(stage: (typeof JOURNEY_STAGES)[number]): ReadonlySet<string> {
  return new Set(JOURNEY_STAGES.slice(0, JOURNEY_STAGES.indexOf(stage) + 1).map(journeyEvent));
}
