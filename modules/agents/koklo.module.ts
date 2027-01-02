import { defineApp, defineModule } from "@koklo/kit";
import { privacy } from "./src/privacy.ts";

export { agentsMessages } from "./src/messages.ts";

/** The app's id: the Tickets app's `Agents` line opens it (KO-909). */
export const AGENTS_APP = "agents";

/** The app's look: teal, the robot (boards FinAgents*). */
export const AGENTS_COLOR = "#1098ad";
export const AGENTS_ICON = "smart_toy";

/** One screen for every route, so the window keeps what it read from one page to the next. */
const screen = () => import("./src/ui/app/agents-screen.tsx");

/**
 * The Agents module (sprint 9, KO-909): the team's coding agents plugged in by MCP, who each acts for, on which machine
 * and what it does now, an agent's sheet with what its person's role lets it do and what it never will, pausing and
 * unplugging it, connecting one without copying a token (KO-910), and what the agents did and their rights (KO-911). It declares no operation: an agent is a personal
 * agent token, the platform's own data, so `agents.*` (`agents.list`, `agents.get`, `agents.pause`, `agents.resume`,
 * `agents.revokeToken`, `agents.authorizations`, `agents.authorize`, `agents.refuse`, `agents.actions`, `agents.rights`)
 * are the platform's (`apps/api/src/agents/`); `En ce moment` is the Tickets module's `tickets.agentActivity` where it is on. A preview
 * module, off unless `KOKLO_PREVIEW_MODULES` lists it.
 */
export const agents = defineModule({
  id: "agents",
  name: "Agents",
  color: AGENTS_COLOR,
  spaces: ["product"],
  // Pausing or unplugging any agent of the team is the core's `agents.manage` (the Owner and the Admin): an agent is a
  // personal token, the core's own data. Anyone pauses or unplugs her own agent.
  permissions: [],
  operations: [],
  privacy,
  apps: [
    defineApp({
      id: AGENTS_APP,
      title: "agents.app.title",
      subtitle: "agents.app.subtitle",
      icon: AGENTS_ICON,
      color: AGENTS_COLOR,
      // The agency's people see the team's agents, the client side never (as `team.members`).
      permission: "team.members",
      routes: [
        { path: "/", load: screen },
        // An agent's sheet (KO-909).
        { path: "/agent/$agent", load: screen },
        // What the agents did, all of it or one person's agents', and their rights (KO-911).
        { path: "/actions", load: screen },
        { path: "/actions/person/$person", load: screen },
        { path: "/rights", load: screen },
        // Connecting an agent (KO-910): the page, the consent an agent's browser lands on, a device's code.
        { path: "/connect", load: screen },
        { path: "/authorize/$request", load: screen },
        { path: "/device", load: screen },
        { path: "/device/$code", load: screen },
      ],
      start: "/",
      // The agents, the actions and the rights are content the screen gives, with each person and her agent.
      sidebar: [],
      dynamicSidebar: true,
      pathInUrl: true,
      // No tile: the Tickets app's `Agents` line, search ⌘K and the dock once minimized open it.
      desktop: { page: "hidden" },
    }),
  ],
});
