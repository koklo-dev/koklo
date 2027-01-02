import {
  type AnyModule,
  type AvailabilityStep,
  defineApp,
  defineModule,
  defineWidget,
  z,
} from "@koklo/kit";
import type { WebMessageKey } from "../../lib/i18n.tsx";

const MANAGE = "organization.manage";
const APP_SHIPPED = "organization.appShipped";

/**
 * What the organization's desktop has to show about projects: still loading, none yet (the first-steps card)
 * or some (the decisions card).
 */
export type OrgState = "loading" | "first" | "welcome" | "busy";

const widget = (options: {
  id: string;
  title: WebMessageKey;
  icon: string;
  order: number;
  /** What the card says when it has nothing to show. */
  empty: WebMessageKey;
  permissions?: readonly string[];
  load: () => Promise<unknown>;
}) =>
  defineWidget({
    id: options.id,
    title: options.title,
    icon: options.icon,
    sizes: ["medium"],
    permissions: options.permissions ?? [],
    emptyState: { message: options.empty },
    desktop: { page: "organization", order: options.order },
    load: options.load,
  });

/** The organization's cards, left to right: what to decide or do first, the team, what Koklo used. */
export function organizationModule(state: OrgState, manages = true): AnyModule {
  const main =
    state === "welcome"
      ? widget({
          id: "welcome",
          title: "web.org.welcome.title",
          icon: "waving_hand",
          order: 1,
          empty: "web.org.start.empty",
          load: () => import("./welcome-widget.tsx"),
        })
      : state === "first"
        ? widget({
            id: "start",
            title: "web.org.start.title",
            icon: "rocket_launch",
            order: 1,
            empty: "web.org.start.empty",
            load: () => import("./start-widget.tsx"),
          })
        : widget({
            id: "decide",
            title: "web.org.decide.title",
            icon: "inbox",
            order: 1,
            empty: "web.org.decide.empty",
            load: () => import("./decide-widget.tsx"),
          });
  return defineModule({
    id: "organization",
    name: "Organization",
    color: "#5b6472",
    spaces: ["product"],
    permissions: [MANAGE],
    operations: [],
    // The step the organization's apps wait for: a release, which no module raises yet.
    events: { [APP_SHIPPED]: z.object({}) },
    widgets: [
      main,
      widget({
        id: "team",
        title: "web.org.team.title",
        icon: "group",
        order: 2,
        empty: "web.org.team.empty",
        load: () => import("./team-widget.tsx"),
      }),
      manages
        ? widget({
            id: "usage",
            title: "web.org.usage.title",
            icon: "auto_awesome",
            order: 3,
            empty: "web.org.usage.empty",
            // Owners and Admins see what Koklo costs; the others have no such card.
            permissions: [MANAGE],
            load: () => import("./usage-widget.tsx"),
          })
        : widget({
            id: "yourAgents",
            title: "web.org.yourAgents.title",
            icon: "smart_toy",
            order: 3,
            empty: "web.org.yourAgents.empty",
            load: () => import("./your-agents-widget.tsx"),
          }),
    ],
  });
}

/**
 * The step the organization's apps wait for. They are made in later sprints (Team in sprint 3, Agents in sprint 9,
 * Activity in sprint 11): until then they open on the coming-up screen. No app unlocks them: the coming-up screen has no button.
 */
const arrives: AvailabilityStep = {
  event: APP_SHIPPED,
  need: "web.org.comingUp.need",
  stage: "web.org.comingUp.stage",
};

const comingApp = (options: {
  id: string;
  title: WebMessageKey;
  purpose: WebMessageKey;
  icon: string;
  color: string;
  order: number;
}) =>
  defineModule({
    id: options.id,
    name: options.id,
    color: options.color,
    spaces: ["product"],
    permissions: [`${options.id}.read`],
    operations: [],
    availableWhen: { purpose: options.purpose, after: [arrives] },
    apps: [
      defineApp({
        id: options.id,
        title: options.title,
        icon: options.icon,
        permission: `${options.id}.read`,
        routes: [{ path: "/", load: () => Promise.resolve({ default: () => null }) }],
        sidebar: [],
        desktop: { page: "organization", order: options.order },
      }),
    ],
  });

/** The organization dock's three apps, with the colours of the boards (FinOrg): Team, Agents, Activity. */
export const organizationApps: readonly AnyModule[] = [
  comingApp({
    id: "team",
    title: "web.apps.team.title",
    purpose: "web.org.comingUp.team.purpose",
    icon: "group",
    color: "#d6409f",
    order: 1,
  }),
  comingApp({
    id: "agents",
    title: "web.apps.agents.title",
    purpose: "web.org.comingUp.agents.purpose",
    icon: "smart_toy",
    color: "#0c8599",
    order: 2,
  }),
  comingApp({
    id: "activity",
    title: "web.apps.activity.title",
    purpose: "web.org.comingUp.activity.purpose",
    icon: "history",
    color: "#8d6748",
    order: 3,
  }),
];

/**
 * The organization dock's apps once the repository's modules are known: a module that brings one of them (the Agents
 * module, KO-909) takes its place in the dock, at its order, instead of its coming-up screen. So an address that opens
 * it on the organization's desktop, with no project, reaches it: the consent page an agent sends its person to
 * (`?w=agents&at=/device/…`, KO-910), found by the tickets journey (KO-913).
 */
export function organizationAppsWith(workspace: readonly AnyModule[]): AnyModule[] {
  return organizationApps.map((coming) => {
    const real = workspace.find((module) => module.id === coming.id);
    const place = coming.apps?.[0]?.desktop;
    if (!real || !place) return coming;
    return {
      ...real,
      apps: real.apps?.map((app) => (app.id === coming.id ? { ...app, desktop: place } : app)),
    } as AnyModule;
  });
}

/** Nothing of the organization's apps has happened yet: every one of them opens on its coming-up screen. */
export const noEventsYet = () => false;
