import {
  type AnyModule,
  type AvailabilityStep,
  defineApp,
  defineModule,
  defineWidget,
  type SidebarItem,
  z,
} from "@koklo/kit";
import type { WebMessageKey } from "../lib/i18n.tsx";
import { noEventsYet, organizationApps, organizationModule } from "../os/org/org-modules.ts";
import { isOrganizationModule } from "../os/workspace-modules.ts";

/**
 * Demo modules for /dev/shell: the journey apps and the second page of the boards FinBureau*, declared like real
 * modules so the page shows the desktop exactly as modules feed it. Development only.
 */
const screen = () =>
  import("./shell-demo-screens.tsx").then((file) => ({ default: file.DemoScreen }));
const ideaScreen = () =>
  import("./shell-demo-screens.tsx").then((file) => ({ default: file.IdeaScreen }));

function demoModule(
  id: string,
  title: WebMessageKey,
  icon: string,
  color: string,
  desktop: { page: "journey" | "more" | "organization" | "hidden"; order: number },
  {
    sidebar = [],
    folder,
    comingUp,
    event,
    load = screen,
  }: {
    /** The screen of every route; the generic demo screen by default. */
    load?: typeof screen;
    sidebar?: SidebarItem[];
    folder?: string[];
    /** The journey step the module marks, `module.pastTense`. */
    event?: string;
    comingUp?: { purpose: WebMessageKey; after: readonly AvailabilityStep[] };
  } = {},
): AnyModule {
  return defineModule({
    id,
    name: id,
    color,
    spaces: ["product"],
    permissions: [`${id}.read`],
    operations: [],
    ...(comingUp ? { availableWhen: comingUp } : {}),
    ...(event ? { events: { [event]: z.object({ projectId: z.string() }) } } : {}),
    apps: [
      defineApp({
        id,
        title,
        icon,
        permission: `${id}.read`,
        routes: [
          { path: "/", load },
          { path: "/$version", load },
        ],
        sidebar,
        desktop,
        ...(folder ? { folder } : {}),
      }),
    ],
  });
}

const journey = (order: number) => ({ page: "journey" as const, order });
const more = (order: number) => ({ page: "more" as const, order });

/**
 * The steps of the journey the later apps wait for (KO-012, FinIdeeAppAVenir), as the Idea, Versions and Tickets
 * modules will declare their events. Until then the demo says which have happened (`?stage=idee` of /dev/shell).
 */
const ideaPublished: AvailabilityStep = {
  event: "idea.published",
  need: "web.devShell.comingUp.idea.need",
  stage: "web.devShell.comingUp.idea.stage",
  unlockedBy: "idea",
  action: "web.devShell.comingUp.idea.action",
};
const versionSigned: AvailabilityStep = {
  event: "versions.signed",
  need: "web.devShell.comingUp.signed.need",
  stage: "web.devShell.comingUp.signed.stage",
  unlockedBy: "versions",
  action: "web.devShell.comingUp.signed.action",
};
const versionBuilt: AvailabilityStep = {
  event: "tickets.versionBuilt",
  need: "web.devShell.comingUp.built.need",
  stage: "web.devShell.comingUp.built.stage",
  unlockedBy: "tickets",
  action: "web.devShell.comingUp.built.action",
};

/** The events that have happened in the demo project: the boards show it in framing, or at its idea (`?stage=idee`). */
export function demoHappened(stage: string | null): (event: string) => boolean {
  const happened = new Set(stage === "idee" ? [] : ["idea.published"]);
  return (event) => happened.has(event);
}

const versionsSidebar: SidebarItem[] = [
  { id: "all", label: "web.devShell.versions.all", icon: "layers", route: "/all" },
  { id: "current", label: "web.devShell.versions.current", icon: "sell", route: "/" },
  { id: "later", label: "web.devShell.versions.later", icon: "schedule", route: "/later" },
];

const widget = (
  id: string,
  title: WebMessageKey,
  size: "small" | "medium" | "large",
  name: string,
  order: number,
  icon?: string,
) =>
  defineWidget({
    id,
    title,
    ...(icon ? { icon } : {}),
    sizes: [size],
    permissions: [],
    emptyState: { message: "web.devShell.widget.decideEmpty" },
    desktop: { page: "journey", order },
    load: () =>
      import("./shell-demo-screens.tsx").then((file) => ({
        default:
          file[
            name as
              | "ProgressWidget"
              | "DecideWidget"
              | "ClientWidget"
              | "FollowingClientWidget"
              | "AgentsWidget"
          ],
      })),
  });

const versions: AnyModule = {
  ...demoModule("versions", "web.devShell.app.versions", "sell", "#d9363e", journey(4), {
    sidebar: versionsSidebar,
    comingUp: { purpose: "web.devShell.comingUp.versions", after: [ideaPublished] },
    event: "versions.signed",
  }),
  widgets: [
    widget("progress", "web.devShell.widget.progress", "large", "ProgressWidget", 1),
    widget("decide", "web.devShell.widget.decide", "medium", "DecideWidget", 2),
    widget("client", "web.devShell.widget.client", "small", "ClientWidget", 3),
  ],
};

/**
 * The desktop's other cards beside the Versions project card of `?versions=desk` (boards FinParBureauV2, FinParMenu):
 * "Cliente" and "Agents au travail", stand-ins until their modules fill them (KO-1207).
 */
export const deskWidgets = [
  widget("client", "web.devShell.widget.client", "small", "FollowingClientWidget", 3, "person"),
  widget("agents", "web.devShell.widget.agents", "small", "AgentsWidget", 4, "smart_toy"),
];

export const demoModules: readonly AnyModule[] = [
  demoModule("idea", "web.devShell.app.idea", "lightbulb", "#f59e0b", journey(1), {
    event: "idea.published",
    load: ideaScreen,
  }),
  // Framing is the folder of deliverables: its tile shows their colours (FinBureauCadrage).
  demoModule("framing", "web.devShell.app.framing", "folder", "#334155", journey(2), {
    folder: ["#2563eb", "#e8590c", "#7c3aed", "#334155", "#16a34a", "#db2777"],
    comingUp: { purpose: "web.devShell.comingUp.framing", after: [ideaPublished] },
  }),
  demoModule("review", "web.devShell.app.review", "rate_review", "#2563eb", journey(3), {
    comingUp: { purpose: "web.devShell.comingUp.review", after: [ideaPublished] },
  }),
  versions,
  demoModule("tickets", "web.devShell.app.tickets", "confirmation_number", "#e8590c", journey(5), {
    comingUp: { purpose: "web.devShell.comingUp.tickets", after: [ideaPublished, versionSigned] },
    event: "tickets.versionBuilt",
  }),
  demoModule("acceptance", "web.devShell.app.acceptance", "rocket_launch", "#16a34a", journey(6), {
    comingUp: {
      purpose: "web.devShell.comingUp.acceptance",
      after: [ideaPublished, versionSigned, versionBuilt],
    },
  }),
  demoModule("delivery", "web.devShell.app.delivery", "cloud_done", "#0d9488", journey(7), {
    comingUp: {
      purpose: "web.devShell.comingUp.delivery",
      after: [ideaPublished, versionSigned, versionBuilt],
    },
  }),
  demoModule("team", "web.devShell.app.team", "group", "#d6409f", journey(8)),
  demoModule("mockups", "web.devShell.app.mockups", "draw", "#1f2937", more(1)),
  demoModule("agents", "web.devShell.app.agents", "smart_toy", "#0c8599", more(2)),
  demoModule("journal", "web.devShell.app.journal", "history", "#8d6748", more(3)),
  demoModule("settings", "web.devShell.app.settings", "tune", "#5b6472", more(9)),
];

const PROJECT_APPS: Record<string, readonly [WebMessageKey, string, string]> = {
  tickets: ["web.devShell.app.tickets", "confirmation_number", "#e8590c"],
  review: ["web.devShell.app.review", "rate_review", "#2563eb"],
  versions: ["web.devShell.app.versions", "sell", "#d9363e"],
};

const demoProjectApp = (id: string) => {
  const [title, icon, color] = PROJECT_APPS[id] ?? PROJECT_APPS.tickets!;
  return demoModule(id, title, icon, color, { page: "hidden", order: 0 });
};

/**
 * The organization's desktop (`?view=org`, boards FinOrg*): its widgets and dock as the real desktop declares them, with
 * a demo Settings app. `first` is the first day, before any project (FinOrgPremierJour).
 */
export function demoOrganizationModules(
  first: boolean,
  workspace: readonly AnyModule[] = [],
  lea = false,
): readonly AnyModule[] {
  // The repository's own apps for the organization (Team) replace their coming-up stand-ins, as on the real desktop.
  const own = workspace.filter(isOrganizationModule);
  return [
    organizationModule(lea ? "welcome" : first ? "first" : "busy", !lea),
    ...own,
    ...organizationApps.filter((app) => !own.some((module) => module.id === app.id)),
    demoModule("settings", "web.devShell.app.settings", "tune", "#5b6472", {
      page: "organization",
      order: 90,
    }),
    // The projects' apps give their tiles to the notifications that come from them; none opens from here.
    ...Object.keys(PROJECT_APPS).map(demoProjectApp),
  ];
}

/** Nothing of the organization's apps has happened yet: they open on their coming-up screens. */
export const demoOrganizationHappened = noEventsYet;
