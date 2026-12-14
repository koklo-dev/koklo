import {
  type AnyModule,
  defineApp,
  defineModule,
  defineWidget,
  type SidebarItem,
} from "@koklo/kit";
import type { WebMessageKey } from "../lib/i18n.tsx";

/**
 * Demo modules for /dev/shell: the journey apps and the second page of the boards FinBureau*, declared like real
 * modules so the page shows the desktop exactly as modules feed it. Development only.
 */
const screen = () =>
  import("./shell-demo-screens.tsx").then((file) => ({ default: file.DemoScreen }));

function demoModule(
  id: string,
  title: WebMessageKey,
  icon: string,
  color: string,
  desktop: { page: "journey" | "more"; order: number },
  { sidebar = [], folder }: { sidebar?: SidebarItem[]; folder?: string[] } = {},
): AnyModule {
  return defineModule({
    id,
    name: id,
    color,
    spaces: ["product"],
    permissions: [`${id}.read`],
    operations: [],
    apps: [
      defineApp({
        id,
        title,
        icon,
        permission: `${id}.read`,
        routes: [
          { path: "/", load: screen },
          { path: "/$version", load: screen },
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
) =>
  defineWidget({
    id,
    title,
    sizes: [size],
    permissions: [],
    emptyState: { message: "web.devShell.widget.decideEmpty" },
    desktop: { page: "journey", order },
    load: () =>
      import("./shell-demo-screens.tsx").then((file) => ({
        default: file[name as "ProgressWidget" | "DecideWidget" | "ClientWidget"],
      })),
  });

const versions: AnyModule = {
  ...demoModule("versions", "web.devShell.app.versions", "sell", "#d9363e", journey(4), {
    sidebar: versionsSidebar,
  }),
  widgets: [
    widget("progress", "web.devShell.widget.progress", "large", "ProgressWidget", 1),
    widget("decide", "web.devShell.widget.decide", "medium", "DecideWidget", 2),
    widget("client", "web.devShell.widget.client", "small", "ClientWidget", 3),
  ],
};

export const demoModules: readonly AnyModule[] = [
  demoModule("idea", "web.devShell.app.idea", "lightbulb", "#f59e0b", journey(1)),
  // Framing is the folder of deliverables: its tile shows their colours (FinBureauCadrage).
  demoModule("framing", "web.devShell.app.framing", "folder", "#334155", journey(2), {
    folder: ["#2563eb", "#e8590c", "#7c3aed", "#334155", "#16a34a", "#db2777"],
  }),
  demoModule("review", "web.devShell.app.review", "rate_review", "#2563eb", journey(3)),
  versions,
  demoModule("tickets", "web.devShell.app.tickets", "confirmation_number", "#e8590c", journey(5)),
  demoModule("acceptance", "web.devShell.app.acceptance", "rocket_launch", "#16a34a", journey(6)),
  demoModule("delivery", "web.devShell.app.delivery", "cloud_done", "#0d9488", journey(7)),
  demoModule("team", "web.devShell.app.team", "group", "#d6409f", journey(8)),
  demoModule("mockups", "web.devShell.app.mockups", "draw", "#1f2937", more(1)),
  demoModule("agents", "web.devShell.app.agents", "smart_toy", "#0c8599", more(2)),
  demoModule("journal", "web.devShell.app.journal", "history", "#8d6748", more(3)),
  demoModule("settings", "web.devShell.app.settings", "tune", "#5b6472", more(9)),
];
