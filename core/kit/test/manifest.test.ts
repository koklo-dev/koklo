import { describe, expect, it } from "vitest";
import {
  defineApp,
  defineConnector,
  defineJob,
  defineTable,
  defineWidget,
  KitManifestError,
  manifestIssues,
  validateModules,
  z,
} from "../src/index.ts";
import { moduleOf, operation, untyped } from "./helpers.ts";

function startupError(run: () => unknown): KitManifestError {
  try {
    run();
  } catch (error) {
    if (error instanceof KitManifestError) return error;
    throw error;
  }
  throw new Error("expected startup to refuse");
}

describe("acceptance criteria (KO-002)", () => {
  it("refuses an operation that does not start with the module id", () => {
    const tickets = moduleOf("tickets", {
      permissions: ["tickets.read"],
      operations: [operation("foo.bar", "tickets.read")],
    });
    const error = startupError(() => validateModules([tickets], { enabled: ["tickets"] }));
    expect(error.issues).toEqual(["Operation foo.bar must start with tickets."]);
    expect(error.message).toContain("Operation foo.bar must start with tickets.");
  });

  it("refuses a module whose required module is disabled, and names it", () => {
    const versions = moduleOf("versions");
    const tickets = moduleOf("tickets", { requires: ["versions"] });
    const error = startupError(() =>
      validateModules([tickets, versions], { enabled: ["tickets"] }),
    );
    expect(error.issues).toEqual(["Module tickets requires versions, which is disabled."]);
  });

  it("refuses a module whose required module is not installed", () => {
    const tickets = moduleOf("tickets", { requires: ["versions"] });
    expect(manifestIssues([tickets])).toEqual([
      "Module tickets requires versions, which is not installed.",
    ]);
  });
});

describe("validateModules", () => {
  it("accepts valid manifests and returns what the platform serves", () => {
    const versions = moduleOf("versions");
    const tickets = moduleOf("tickets", { requires: ["versions"] });
    const notes = moduleOf("notes");
    const result = validateModules([tickets, versions, notes], {
      enabled: ["tickets", "versions"],
      corePermissions: ["project.read"],
    });
    expect(result.modules.map((m) => m.id)).toEqual(["tickets", "versions"]);
    expect(result.operations.map((op) => op.id)).toEqual(["tickets.list", "versions.list"]);
    expect(result.permissions).toEqual([
      "project.read",
      "tickets.read",
      "tickets.write",
      "versions.read",
      "versions.write",
    ]);
  });

  it("enables every module by default and accepts an empty list", () => {
    expect(validateModules([moduleOf("notes")]).modules).toHaveLength(1);
    expect(validateModules([])).toEqual({
      modules: [],
      connectors: [],
      operations: [],
      permissions: [],
    });
  });

  it("refuses an id that is not kebab-case", () => {
    const issues = manifestIssues([moduleOf("Tickets")]);
    expect(issues).toContain(
      "Module id Tickets must be kebab-case (lowercase letters, digits and dashes, e.g. google-analytics).",
    );
  });

  it("accepts kebab-case ids with dashes", () => {
    expect(manifestIssues([moduleOf("google-analytics")])).toEqual([]);
  });

  it("refuses an operation verb that is not camelCase", () => {
    const tickets = moduleOf("tickets", {
      operations: [operation("tickets.Move", "tickets.read")],
    });
    expect(manifestIssues([tickets])).toEqual([
      "Operation tickets.Move must be tickets.<camelCase>, e.g. tickets.move.",
    ]);
  });

  it("refuses a permission outside the module.read|write|<action> format", () => {
    const tickets = moduleOf("tickets", {
      permissions: ["tickets.read", "versions.sign", "tickets"],
      operations: [],
    });
    expect(manifestIssues([tickets])).toEqual([
      "Permission versions.sign of module tickets must be tickets.read, tickets.write or tickets.<action>.",
      "Permission tickets of module tickets must be tickets.read, tickets.write or tickets.<action>.",
    ]);
  });

  it("refuses a permission no enabled module declares", () => {
    const versions = moduleOf("versions", { permissions: ["versions.sign"], operations: [] });
    const tickets = moduleOf("tickets", {
      operations: [operation("tickets.sign", "versions.sign")],
    });
    expect(manifestIssues([tickets, versions], { enabled: ["tickets"] })).toEqual([
      "Operation tickets.sign needs permission versions.sign, which no enabled module declares.",
    ]);
    expect(manifestIssues([tickets, versions])).toEqual([]);
  });

  it("accepts a core permission given by the platform", () => {
    const tickets = moduleOf("tickets", {
      operations: [operation("tickets.overview", "project.read")],
    });
    expect(manifestIssues([tickets], { corePermissions: ["project.read"] })).toEqual([]);
  });

  it("refuses duplicates", () => {
    const tickets = moduleOf("tickets", {
      permissions: ["tickets.read", "tickets.read"],
      operations: [
        operation("tickets.list", "tickets.read"),
        operation("tickets.list", "tickets.read"),
      ],
    });
    expect(manifestIssues([tickets, moduleOf("tickets")])).toEqual([
      "Module tickets declares permission tickets.read more than once.",
      "Module tickets is declared more than once.",
      "Operation tickets.list is declared more than once.",
    ]);
  });

  it("refuses an enabled module that is not installed", () => {
    expect(manifestIssues([], { enabled: ["crm"] })).toEqual([
      "Enabled module crm is not installed.",
    ]);
  });

  it("refuses a module that requires itself", () => {
    expect(manifestIssues([moduleOf("tickets", { requires: ["tickets"] })])).toEqual([
      "Module tickets cannot require itself.",
    ]);
  });

  it("checks the names of events, jobs, tables, spaces and the color", () => {
    const job = (id: string) =>
      defineJob({ id, summary: "Runs.", input: z.object({}), run: () => Promise.resolve() });
    const tickets = moduleOf("tickets", {
      color: "blue",
      spaces: ["Product"],
      events: { "tickets.moved": z.object({}), "versions.signed": z.object({}) },
      jobs: [job("tickets.compare-screen"), job("tickets.Compare")],
      tables: [defineTable("tickets_sprints", {}), defineTable("sprints", {})],
      migrations: "migrations",
    });
    expect(manifestIssues([tickets])).toEqual([
      "Module tickets color blue must be a lowercase hex color like #3b82f6.",
      "Module tickets: space template Product must be kebab-case (lowercase letters, digits and dashes, e.g. google-analytics).",
      "Event versions.signed must start with tickets.",
      "Job tickets.Compare must be tickets.<kebab-name>, e.g. tickets.compare-screen.",
      "Table sprints must start with tickets_.",
    ]);
  });

  it("checks the colours a folder app shows on its tile", () => {
    const framing = moduleOf("framing", {
      apps: [
        defineApp({
          id: "framing",
          title: "framing.app.title",
          icon: "folder",
          permission: "framing.read",
          routes: [],
          sidebar: [],
          folder: ["#2563eb", "Orange"],
        }),
      ],
      permissions: ["framing.read"],
    });
    expect(manifestIssues([framing])).toEqual([
      "Module framing: app framing folder color Orange must be a lowercase hex color like #3b82f6.",
    ]);
  });

  it("prefixes tables of a kebab-case module with underscores", () => {
    const ga = moduleOf("google-analytics", {
      tables: [defineTable("google_analytics_reports", {})],
      migrations: "migrations",
    });
    expect(manifestIssues([ga])).toEqual([]);
  });
});

describe("readable shape errors", () => {
  it("names the module and the field", () => {
    const broken = untyped<ReturnType<typeof moduleOf>>({
      ...moduleOf("tickets"),
      name: "",
      operations: [{ ...operation("tickets.list", "tickets.read"), effect: "delete" }],
      requier: ["versions"],
    });
    expect(manifestIssues([broken])).toEqual([
      "Module tickets: name: must not be empty",
      'Module tickets: operations[0].effect: Invalid option: expected one of "read"|"write"|"irreversible"',
      'Module tickets: Unrecognized key: "requier"',
    ]);
  });

  it("asks for the define helpers", () => {
    const plain = untyped<ReturnType<typeof moduleOf>>({
      id: "tickets",
      name: "Tickets",
      color: "#3b82f6",
      spaces: [],
      permissions: [],
      operations: [{ id: "tickets.list" }],
    });
    const issues = manifestIssues([plain]);
    expect(issues).toContain("Module tickets: kind: must be created with defineModule");
    expect(issues).toContain(
      "Module tickets: spaces: must list at least one space template, e.g. product",
    );
    expect(issues).toContain(
      "Module tickets: operations[0].kind: must be created with defineOperation",
    );
    expect(issues).toContain("Module tickets: operations[0].input: must be a zod schema");
  });

  it("numbers a manifest without an id", () => {
    expect(manifestIssues([untyped(null)])[0]).toMatch(/^Module #0: /);
  });
});

describe("apps and widgets in manifests", () => {
  const load = () => Promise.resolve({});
  const board = defineApp({
    id: "board",
    title: "tickets.app.title",
    icon: "view_kanban",
    permission: "tickets.read",
    routes: [{ path: "/", load }],
    sidebar: [{ id: "sprints", label: "tickets.sidebar.sprints", icon: "list", route: "/" }],
    client: {
      title: "tickets.client.title",
      icon: "timeline",
      routes: [{ path: "/", load, permission: "tickets.validate" }],
      sidebar: [],
    },
  });
  const widget = (sizes: ("small" | "medium" | "large")[], defaultSize?: "large") =>
    defineWidget({
      id: "current-sprint",
      title: "tickets.widget.title",
      sizes,
      ...(defaultSize === undefined ? {} : { defaultSize }),
      permissions: ["tickets.read"],
      emptyState: { message: "tickets.widget.empty" },
      load,
    });

  it("accepts a module with a window and a widget", () => {
    const tickets = moduleOf("tickets", {
      permissions: ["tickets.read", "tickets.validate"],
      apps: [board],
      widgets: [widget(["small", "medium"])],
    });
    expect(manifestIssues([tickets])).toEqual([]);
  });

  it("checks their permissions and sizes", () => {
    const tickets = moduleOf("tickets", {
      apps: [board],
      widgets: [widget(["small"], "large"), untyped(widget([]))],
    });
    expect(manifestIssues([tickets])).toEqual([
      "Module tickets: widgets[1].sizes: must list at least one size",
    ]);
    const valid = moduleOf("tickets", { apps: [board], widgets: [widget(["small"], "large")] });
    expect(manifestIssues([valid])).toEqual([
      "Module tickets: widget current-sprint has default size large, which is not one of its sizes.",
      "App tickets/board needs permission tickets.validate, which no enabled module declares.",
    ]);
  });

  it("places a tile on a desktop page, and refuses a page that does not exist", () => {
    const permissions = ["tickets.read", "tickets.validate"];
    const journey = defineApp({ ...board, desktop: { page: "journey", order: 5 } });
    expect(manifestIssues([moduleOf("tickets", { permissions, apps: [journey] })])).toEqual([]);
    const lost = untyped<typeof board>({ ...board, desktop: { page: "third" } });
    expect(manifestIssues([moduleOf("tickets", { permissions, apps: [lost] })])[0]).toMatch(
      /^Module tickets: apps\[0\]\.desktop\.page: /,
    );
  });
});

describe("the shared view of an app (apps[].client, KO-306)", () => {
  const load = () => Promise.resolve({});
  const appWith = (client: Record<string, unknown>) =>
    defineApp({
      id: "tickets",
      title: "tickets.app.title",
      icon: "view_kanban",
      permission: "tickets.read",
      routes: [{ path: "/", load }],
      sidebar: [],
      client: {
        title: "tickets.client.title",
        icon: "timeline",
        routes: [{ path: "/", load }],
        sidebar: [],
        ...client,
      },
    } as never);
  const issuesOf = (client: Record<string, unknown>) =>
    manifestIssues([
      moduleOf("tickets", { permissions: ["tickets.read"], apps: [appWith(client)] }),
    ]);

  it("accepts a view for the start of the project and one for a later stage that says what it waits for", () => {
    expect(issuesOf({ color: "#2563eb", order: 2 })).toEqual([]);
    expect(
      issuesOf({
        stage: "construction",
        waiting: {
          purpose: "tickets.client.purpose",
          need: "tickets.client.need",
          stage: "tickets.client.stage",
        },
      }),
    ).toEqual([]);
  });

  it("asks for the coming-up texts of a later stage, and for a known stage", () => {
    expect(issuesOf({ stage: "validation" })).toEqual([
      "Module tickets: app tickets client view is for the stage validation: it must say what its coming-up screen tells with waiting: { purpose, need, stage }.",
    ]);
    expect(issuesOf({ stage: "soon" })[0]).toMatch(/^Module tickets: apps\[0\]\.client\.stage: /);
  });

  it("checks its color, its routes and that its sidebar points at them", () => {
    expect(issuesOf({ color: "blue" })).toEqual([
      "Module tickets: app tickets client view color blue must be a lowercase hex color like #3b82f6.",
    ]);
    expect(issuesOf({ routes: [] })).toEqual([
      "Module tickets: app tickets client view must have at least one route.",
    ]);
    expect(
      issuesOf({ sidebar: [{ id: "later", label: "tickets.client.later", route: "/later" }] }),
    ).toEqual([
      "Module tickets: app tickets client view: sidebar entry later points at /later, which is not one of its routes.",
    ]);
  });

  it("refuses a route twice, texts that would never show, an unknown key and a fractional order", () => {
    expect(
      issuesOf({
        routes: [
          { path: "/", load },
          { path: "/", load },
        ],
      }),
    ).toEqual(["Module tickets: app tickets client view declares the route / more than once."]);
    expect(
      issuesOf({
        waiting: { purpose: "tickets.client.purpose", need: "tickets.client.need", stage: "x" },
      }),
    ).toEqual([
      "Module tickets: app tickets client view is available from the start (stage idea): its waiting texts would never show, remove them or give it a later stage.",
    ]);
    expect(issuesOf({ colour: "#2563eb" })[0]).toMatch(/^Module tickets: apps\[0\]\.client: /);
    expect(issuesOf({ order: 1.5 })[0]).toMatch(/^Module tickets: apps\[0\]\.client\.order: /);
  });

  it("lets a module share one of its apps with the client side, not several", () => {
    const second = defineApp({
      id: "board",
      title: "tickets.board.title",
      icon: "view_kanban",
      permission: "tickets.read",
      routes: [{ path: "/", load }],
      sidebar: [],
      client: {
        title: "tickets.board.client",
        icon: "timeline",
        routes: [{ path: "/", load }],
        sidebar: [],
      },
    } as never);
    expect(
      manifestIssues([
        moduleOf("tickets", { permissions: ["tickets.read"], apps: [appWith({}), second] }),
      ]),
    ).toEqual([
      "Module tickets: apps tickets, board all declare a client view; a module shares one app with the client side, give the others their own module.",
    ]);
  });

  it("checks the permissions it names like the app's own", () => {
    expect(issuesOf({ permission: "tickets.validate" })).toEqual([
      "App tickets/tickets needs permission tickets.validate, which no enabled module declares.",
    ]);
  });
});

describe("connectors", () => {
  const github = defineConnector({
    id: "github",
    name: "GitHub",
    auth: {
      type: "oauth2",
      authorizeUrl: "https://github.com/login/oauth/authorize",
      tokenUrl: "https://github.com/login/oauth/access_token",
      scopes: ["repo"],
    },
    permissions: ["github.read"],
    operations: [operation("github.listRepositories", "github.read")],
    limits: { requestsPerMinute: 60 },
  });

  it("serves the operations and permissions of valid connectors", () => {
    const result = validateModules([], { connectors: [github] });
    expect(result.operations.map((op) => op.id)).toEqual(["github.listRepositories"]);
    expect(result.permissions).toEqual(["github.read"]);
  });

  it("applies the same naming rules", () => {
    const broken = defineConnector({
      id: "GitHub",
      name: "GitHub",
      auth: { type: "none" },
      permissions: ["github.read"],
      operations: [operation("github.list", "github.read")],
    });
    expect(manifestIssues([], { connectors: [broken] })).toEqual([
      "Connector id GitHub must be kebab-case (lowercase letters, digits and dashes, e.g. google-analytics).",
      "Permission github.read of connector GitHub must be GitHub.read, GitHub.write or GitHub.<action>.",
      "Operation github.list must start with GitHub.",
    ]);
  });

  it("refuses an invalid authentication and a clash with a module id", () => {
    const broken = untyped<typeof github>({
      ...github,
      auth: { type: "apiKey", fields: [] },
    });
    expect(manifestIssues([moduleOf("github")], { connectors: [broken, github] })).toEqual([
      "Connector github: auth.fields: must list at least one field",
      "Module github and connector github share the same id.",
    ]);
  });
});

describe("availableWhen (KO-012)", () => {
  const load = () => Promise.resolve({});
  const appOf = (id: string) =>
    defineApp({
      id,
      title: `${id}.app.title`,
      icon: "apps",
      permission: `${id}.read`,
      routes: [{ path: "/", load }],
      sidebar: [],
    });
  const idea = moduleOf("idea", {
    apps: [appOf("idea")],
    events: { "idea.published": z.object({ projectId: z.uuid() }) },
  });
  const step = {
    event: "idea.published",
    need: "tickets.comingUp.need",
    stage: "tickets.comingUp.stage",
    unlockedBy: "idea",
    action: "tickets.comingUp.action",
  };

  it("accepts a module that waits for a declared event and points to an installed app", () => {
    const tickets = moduleOf("tickets", {
      apps: [appOf("tickets")],
      availableWhen: { purpose: "tickets.comingUp.purpose", after: [step] },
    });
    expect(manifestIssues([idea, tickets])).toEqual([]);
  });

  it("refuses an event nobody declares and an app nobody has", () => {
    const tickets = moduleOf("tickets", {
      availableWhen: {
        purpose: "tickets.comingUp.purpose",
        after: [{ ...step, event: "idea.framed", unlockedBy: "ideas" }],
      },
    });
    expect(manifestIssues([idea, tickets])).toEqual([
      "Module tickets is available after idea.framed, which no installed module declares.",
      "Module tickets points to app ideas to unlock it, which no installed module has.",
    ]);
  });

  it("accepts a step no app unlocks, which has no button", () => {
    const { event, need, stage } = step;
    const tickets = moduleOf("tickets", {
      apps: [appOf("tickets")],
      availableWhen: { purpose: "tickets.comingUp.purpose", after: [{ event, need, stage }] },
    });
    expect(manifestIssues([idea, tickets])).toEqual([]);
  });

  it("refuses an app to open without the text of its button", () => {
    const { event, need, stage, unlockedBy } = step;
    const tickets = moduleOf("tickets", {
      availableWhen: {
        purpose: "tickets.comingUp.purpose",
        after: [{ event, need, stage, unlockedBy }],
      },
    });
    expect(manifestIssues([idea, tickets])).toEqual([
      "Module tickets points to app idea without the text of its button.",
    ]);
  });

  it("refuses an empty list of steps and a missing text", () => {
    const tickets = moduleOf("tickets", {
      availableWhen: untyped({ purpose: "", after: [] }),
    });
    expect(manifestIssues([tickets])).toEqual([
      "Module tickets: availableWhen.purpose: must not be empty",
      "Module tickets: availableWhen.after: must list at least one step",
    ]);
  });
});
