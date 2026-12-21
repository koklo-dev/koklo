import { describe, expect, it } from "vitest";
import {
  clientModulesOf,
  defineApp,
  defineModule,
  JOURNEY_STAGES,
  journeyEvent,
  reachedJourneyEvents,
} from "../src/index.ts";

const load = () => Promise.resolve({});

const idea = defineModule({
  id: "idea",
  name: "Idea",
  color: "#f59e0b",
  spaces: ["product"],
  permissions: ["idea.read"],
  operations: [],
  apps: [
    defineApp({
      id: "idea",
      title: "idea.app.title",
      icon: "lightbulb",
      permission: "idea.read",
      routes: [{ path: "/", load }],
      sidebar: [],
      desktop: { page: "journey", order: 1 },
      client: {
        title: "idea.client.title",
        icon: "menu_book",
        color: "#2563eb",
        order: 1,
        routes: [{ path: "/", load }],
        sidebar: [{ id: "need", label: "idea.client.need", route: "/" }],
      },
    }),
  ],
});

const tickets = defineModule({
  id: "tickets",
  name: "Tickets",
  color: "#e8590c",
  spaces: ["product"],
  permissions: ["tickets.read"],
  operations: [],
  apps: [
    defineApp({
      id: "tickets",
      title: "tickets.app.title",
      icon: "confirmation_number",
      permission: "tickets.read",
      routes: [{ path: "/", load }],
      sidebar: [],
      client: {
        title: "tickets.client.title",
        icon: "timeline",
        permission: "tickets.read",
        stage: "validation",
        waiting: { purpose: "p", need: "n", stage: "s" },
        routes: [{ path: "/", load }],
        sidebar: [],
      },
    }),
  ],
  widgets: [],
});

const agencyOnly = defineModule({
  id: "team",
  name: "Team",
  color: "#d6409f",
  spaces: ["product"],
  permissions: ["team.read"],
  operations: [],
  apps: [
    defineApp({
      id: "team",
      title: "team.app.title",
      icon: "group",
      permission: "team.read",
      routes: [{ path: "/", load }],
      sidebar: [],
    }),
  ],
});

describe("clientModulesOf", () => {
  it("gives one module per shared view, and nothing for an app without one", () => {
    const modules = clientModulesOf([idea, tickets, agencyOnly]);
    expect(modules.map((module) => module.id)).toEqual(["idea", "tickets"]);
    expect(modules.flatMap((module) => module.apps ?? []).map((app) => app.title)).toEqual([
      "idea.client.title",
      "tickets.client.title",
    ]);
  });

  it("shows the shared view's tile, routes and sidebar, never the agency's", () => {
    const [module] = clientModulesOf([idea]);
    const app = module?.apps?.[0];
    expect(module?.color).toBe("#2563eb");
    expect(app?.icon).toBe("menu_book");
    expect(app?.sidebar.map((item) => item.id)).toEqual(["need"]);
    expect(app?.desktop).toEqual({ page: "journey", order: 1 });
    expect(app?.client).toBeUndefined();
    expect(module?.widgets).toBeUndefined();
  });

  it("makes an app of a later stage wait for that stage on its coming-up screen", () => {
    const [ideaModule, ticketsModule] = clientModulesOf([idea, tickets]);
    expect(ideaModule?.availableWhen).toBeUndefined();
    expect(ticketsModule?.availableWhen?.after.map((step) => step.event)).toEqual([
      journeyEvent("validation"),
    ]);
  });

  it("raises every stage up to the current one", () => {
    expect([...reachedJourneyEvents("framing")]).toEqual(["journey.idea", "journey.framing"]);
    expect(reachedJourneyEvents("delivery").size).toBe(JOURNEY_STAGES.length);
  });
});
