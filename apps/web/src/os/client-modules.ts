import {
  type AnyModule,
  clientModulesOf,
  defineApp,
  defineModule,
  type JourneyStage,
  stageReached,
} from "@koklo/kit";
import type { WebMessageKey } from "../lib/i18n.tsx";

/**
 * What the client's desktop shows of the apps still to come (KO-306, boards FinMarieConstruction, FinMarieEssais and
 * FinMarieEnLigne): Avancement, Vos essais and Votre site. The modules that give them (tickets, KO-912; acceptance and
 * delivery: sprints 10 and 11) declare their own shared view (`apps[].client`); until then each of these opens on
 * the "coming up" screen of its stage. A module that declares a shared view under the same app id takes the place of
 * the one here, so nothing else changes when it lands.
 */
const comingApp = (options: {
  id: string;
  stage: JourneyStage;
  icon: string;
  color: string;
  order: number;
  title: WebMessageKey;
  purpose: WebMessageKey;
  need: WebMessageKey;
  waits: WebMessageKey;
}): AnyModule =>
  defineModule({
    id: options.id,
    name: options.id,
    color: options.color,
    spaces: ["client"],
    permissions: [`${options.id}.read`],
    operations: [],
    apps: [
      defineApp({
        id: options.id,
        title: options.title,
        icon: options.icon,
        permission: `${options.id}.read`,
        routes: [{ path: "/", load: () => import("./windows/client-soon-window.tsx") }],
        sidebar: [],
        client: {
          title: options.title,
          icon: options.icon,
          color: options.color,
          order: options.order,
          stage: options.stage,
          waiting: { purpose: options.purpose, need: options.need, stage: options.waits },
          routes: [{ path: "/", load: () => import("./windows/client-soon-window.tsx") }],
          sidebar: [],
        },
      }),
    ],
  });

export const clientComingModules: readonly AnyModule[] = [
  comingApp({
    // The Tickets module's own shared view takes its place once enabled in her space (KO-912).
    id: "tickets",
    stage: "construction",
    icon: "timeline",
    color: "#e8590c",
    order: 20,
    title: "web.clientDesktop.progress.title",
    purpose: "web.clientDesktop.progress.purpose",
    need: "web.clientDesktop.progress.need",
    waits: "web.clientDesktop.progress.stage",
  }),
  comingApp({
    // The Acceptance module's own shared view, `Vos essais`, takes its place once enabled in her space (KO-1005).
    id: "acceptance",
    stage: "acceptance",
    icon: "rocket_launch",
    color: "#16a34a",
    order: 30,
    title: "web.clientDesktop.trials.title",
    purpose: "web.clientDesktop.trials.purpose",
    need: "web.clientDesktop.trials.need",
    waits: "web.clientDesktop.trials.stage",
  }),
  comingApp({
    id: "client-site",
    stage: "delivery",
    icon: "language",
    color: "#0d9488",
    order: 40,
    title: "web.clientDesktop.site.title",
    purpose: "web.clientDesktop.site.purpose",
    need: "web.clientDesktop.site.need",
    waits: "web.clientDesktop.site.stage",
  }),
];

/**
 * The stage her groups go by (`clientGroup.stage`, KO-507): where the project stands, or the validation once a version
 * was handed to her (`versionHanded` of `desktop.get`). What she was given to read stays when the current version is back
 * in framing with her changes, or is the next one once she signed.
 */
export function clientGroupStage(stage: JourneyStage, versionHanded: boolean): JourneyStage {
  return versionHanded && !stageReached(stage)("validation") ? "validation" : stage;
}

/**
 * The apps of a client's desktop: the shared views of the modules enabled in her spaces (`enabled`, from
 * `desktop.get`), then the apps still to come that no module gives yet. The groups that join another app's window
 * (`clientGroup`, KO-507) show once `stage` reached theirs (`clientGroupStage`). Which of them she
 * may open is still the server's call.
 */
export function clientDesktopModules(
  workspace: readonly AnyModule[],
  enabled: readonly string[],
  stage: JourneyStage = "idea",
): AnyModule[] {
  const shared = clientModulesOf(
    workspace.filter((module) => enabled.includes(module.id)),
    stageReached(stage),
  );
  const given = new Set(shared.flatMap((module) => (module.apps ?? []).map((app) => app.id)));
  const coming = clientComingModules.filter(
    (module) => !(module.apps ?? []).some((app) => given.has(app.id)),
  );
  return [...shared, ...clientModulesOf(coming)];
}
