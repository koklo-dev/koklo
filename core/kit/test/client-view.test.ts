import { describe, expect, it } from "vitest";
import {
  type AnyOperation,
  type ClientGroupDefinition,
  clientModulesOf,
  defineApp,
  defineModule,
  defineOperation,
  JOURNEY_STAGES,
  journeyEvent,
  manifestIssues,
  reachedJourneyEvents,
  z,
} from "../src/index.ts";
import { operation } from "./helpers.ts";

const load = () => Promise.resolve({});
const attentionLoad = () => Promise.resolve({ default: () => [] });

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

describe("a shared view that says what it waits for (KO-307)", () => {
  const withAttention = (
    attention: Record<string, unknown>,
    operations: readonly AnyOperation[] = [read],
  ) =>
    defineModule({
      id: "idea",
      name: "Idea",
      color: "#f59e0b",
      spaces: ["product", "client"],
      permissions: ["idea.read", "idea.comment"],
      operations,
      apps: [
        defineApp({
          id: "idea",
          title: "idea.app.title",
          icon: "lightbulb",
          permission: "idea.read",
          routes: [{ path: "/", load }],
          sidebar: [],
          client: {
            title: "idea.client.title",
            icon: "menu_book",
            routes: [{ path: "/", load }],
            sidebar: [],
            attention: { load, ...attention } as never,
          },
        }),
      ],
    });
  const read = operation("idea.comments", "idea.read");
  const write = defineOperation({
    id: "idea.comment",
    summary: "s",
    permission: "idea.comment",
    input: z.object({}),
    output: z.object({}),
    effect: "reversible",
    run: async () => ({}),
    log: () => "k",
  } as never);

  it("is valid when it names a read operation and a permission of the module", () => {
    expect(
      manifestIssues([withAttention({ operation: "idea.comments", permission: "idea.comment" })]),
    ).toEqual([]);
  });

  it("must name a read operation of the module", () => {
    const issues = manifestIssues([
      withAttention({ operation: "idea.comment", permission: "idea.comment" }, [read, write]),
      withAttention({ operation: "idea.nothing", permission: "idea.comment" }),
    ]);
    expect(issues.join("\n")).toContain("must be a read operation of the module");
  });

  it("must name a permission of the module", () => {
    expect(
      manifestIssues([
        withAttention({ operation: "idea.comments", permission: "tickets.read" }),
      ]).join("\n"),
    ).toContain("attention permission tickets.read");
  });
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

  it("keeps the sidebar entries a shared view's screen gives (KO-912)", () => {
    const given = defineModule({
      ...tickets,
      apps: [
        defineApp({
          ...(tickets.apps?.[0] as object),
          client: { ...(tickets.apps?.[0]?.client as object), dynamicSidebar: true },
        } as never),
      ],
    });
    expect(manifestIssues([given])).toEqual([]);
    expect(clientModulesOf([given])[0]?.apps?.[0]?.dynamicSidebar).toBe(true);
    expect(clientModulesOf([tickets])[0]?.apps?.[0]?.dynamicSidebar).toBeUndefined();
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

describe("a module's group in another app's client window (clientGroup, KO-507)", () => {
  const section = () => Promise.resolve({});
  const progress = defineOperation({
    id: "spec.clientSpec",
    summary: "What the client reads.",
    permission: "spec.read",
    effect: "read",
    input: z.object({ projectId: z.uuid() }),
    output: z.object({}),
    run: async () => ({}),
  });
  const spec = defineModule({
    id: "spec",
    name: "Spec",
    color: "#1e40af",
    spaces: ["product", "client"],
    permissions: ["spec.read", "spec.validate"],
    operations: [progress],
    apps: [
      defineApp({
        id: "spec",
        title: "spec.app.title",
        icon: "checklist",
        permission: "spec.read",
        routes: [{ path: "/", load }],
        sidebar: [],
        clientGroup: {
          joins: "idea",
          label: "spec.client.group",
          stage: "validation",
          start: "/spec",
          routes: [
            { path: "/spec", load },
            { path: "/spec/$group", load },
          ],
          sidebar: [{ id: "all", label: "spec.client.all", route: "/spec" }],
          section,
          attention: {
            operation: "spec.clientSpec",
            permission: "spec.validate",
            load: attentionLoad,
          },
        },
      }),
    ],
  });
  const windowOf = (modules: ReturnType<typeof clientModulesOf>) =>
    modules.find((module) => module.id === "idea")?.apps?.[0];

  it("adds its routes, its entries under its header and its section to the window it joins, once the stage is reached", () => {
    const at = (stage: (typeof JOURNEY_STAGES)[number]) =>
      clientModulesOf(
        [idea, spec],
        (reached) => JOURNEY_STAGES.indexOf(reached) <= JOURNEY_STAGES.indexOf(stage),
      );
    const before = windowOf(at("framing"));
    expect(before?.routes.map((route) => route.path)).toEqual(["/"]);
    expect(before?.sections).toBeUndefined();
    expect(before?.start).toBeUndefined();
    for (const stage of ["validation", "construction"] as const) {
      const joined = windowOf(at(stage));
      expect(joined?.routes.map((route) => route.path)).toEqual(["/", "/spec", "/spec/$group"]);
      expect(joined?.sidebar.map((item) => [item.id, item.group])).toEqual([
        ["need", undefined],
        ["all", "spec.client.group"],
      ]);
      expect(joined?.sections).toEqual([{ id: "spec", load: section, group: "spec.client.group" }]);
      expect(joined?.start).toBe("/spec");
    }
    // It never becomes a tile of its own.
    expect(at("delivery").map((module) => module.id)).toEqual(["idea"]);
  });

  it("shows nowhere when the app it joins is not there, and only from the start by default", () => {
    expect(clientModulesOf([spec])).toEqual([]);
    expect(windowOf(clientModulesOf([idea, spec]))?.routes).toHaveLength(1);
  });

  it("is checked: routes under the module's id, entries and start among them, a read for attention", () => {
    expect(manifestIssues([idea, spec])).toEqual([]);
    const wrong = defineModule({
      ...spec,
      apps: [
        defineApp({
          ...(spec.apps[0] as NonNullable<typeof spec.apps>[number]),
          clientGroup: {
            joins: "Idea",
            label: "spec.client.group",
            start: "/nowhere",
            routes: [{ path: "/pour-qui", load }],
            sidebar: [{ id: "all", label: "spec.client.all", route: "/spec" }],
            attention: { operation: "spec.missing", permission: "spec.other", load: attentionLoad },
          },
        }),
      ],
    });
    const issues = manifestIssues([idea, wrong]).join("\n");
    expect(issues).toContain("route /pour-qui must start with /spec");
    expect(issues).toContain("sidebar entry all points at /spec, which is not one of its routes");
    expect(issues).toContain("start /nowhere is not one of its routes");
    expect(issues).toContain("attention names spec.missing, which must be a read operation");
    expect(issues).toContain(
      "attention permission spec.other must be one of the module's permissions",
    );
    expect(issues).toContain("joined app");
  });

  it("may wait for several things, each checked (KO-808)", () => {
    const several = (second: Record<string, unknown>) =>
      defineModule({
        ...spec,
        apps: [
          defineApp({
            ...(spec.apps[0] as NonNullable<typeof spec.apps>[number]),
            clientGroup: {
              ...((spec.apps[0] as NonNullable<typeof spec.apps>[number])
                .clientGroup as ClientGroupDefinition),
              attention: [
                { operation: "spec.clientSpec", permission: "spec.validate", load: attentionLoad },
                { load: attentionLoad, ...second } as never,
              ],
            },
          }),
        ],
      });
    expect(
      manifestIssues([
        idea,
        several({ operation: "spec.clientSpec", permission: "spec.validate" }),
      ]),
    ).toEqual([]);
    expect(
      manifestIssues([
        idea,
        several({ operation: "spec.missing", permission: "spec.validate" }),
      ]).join("\n"),
    ).toContain("attention names spec.missing, which must be a read operation");
  });
});
