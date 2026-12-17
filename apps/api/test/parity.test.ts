import type { Database } from "@koklo/db";
import { example, exampleMessages } from "@koklo/example";
import type { ValidatedModules } from "@koklo/kit";
import { os } from "@orpc/server";
import { describe, expect, it } from "vitest";
import { type AppOptions, createApp, operationDoorsOf } from "../src/app.ts";
import type { ApiDeps } from "../src/deps.ts";
import { mcpToolsOf } from "../src/mcp/server.ts";
import { loadModules } from "../src/modules.ts";
import {
  type DoorInventory,
  HTTP_ROUTES_OUTSIDE_OPERATIONS,
  httpRoutesOf,
  LEGACY_RPC_ROUTES,
  parityProblems,
  rpcRoutesOf,
} from "../src/operations/parity.ts";

/**
 * Parity of the three doors (ADR 0005, KO-005), on the app's real wiring. Building the app touches no database, so
 * this runs in CI without Postgres.
 */

const deps = {
  db: {} as Database,
  hub: { subscribe: () => () => undefined },
  actorOf: async () => undefined,
  gitMode: "local",
  cipher: null,
  github: undefined,
  webhookSecret: undefined,
  requestSync: async () => true,
} as unknown as ApiDeps;

function optionsWith(modules?: ValidatedModules): AppOptions {
  return {
    authHandler: async () => new Response(null, { status: 204 }),
    authSecret: "unused",
    publicUrl: "http://koklo.test",
    loginMethods: { github: false, magicLink: true },
    devSignIn: async () => undefined,
    ...(modules ? { modules, messages: [exampleMessages] } : {}),
  };
}

const anyone = { userId: "parity", organizationId: "parity", request: null };

/** What each door of an app built with these options serves. */
function inventoryOf(options: AppOptions): DoorInventory {
  const doors = operationDoorsOf(deps, options);
  return {
    operations: doors.registry.operations.map((entry) => entry.operation.id),
    rpcRoutes: rpcRoutesOf(doors.router),
    mcpTools: mcpToolsOf(doors.registry).map((tool) => tool.name),
    agentTools: Object.keys(doors.agentTools(anyone)),
    httpRoutes: httpRoutesOf(createApp(deps, options)),
  };
}

/** The example module's operations and the platform's own, each on the three doors. */
const COVERED = [
  "example.hello",
  "example.wave",
  "example.seal",
  "agents.createToken",
  "notifications.list",
  "notifications.markRead",
  "notifications.markAllRead",
  "search.query",
  "account.setPreferences",
  "organization.setDefaults",
  "team.setActiveOrganization",
  "team.createOrganization",
  "team.checkSlug",
  "team.summary",
  "agent.monthlyUsage",
  // Ported from the hand-written routes (KO-019).
  "me.get",
  "projects.list",
  "projects.create",
  // Opening a project and changing its name and sentence (KO-107).
  "projects.get",
  "projects.update",
  // A project's creation, its content language and its people (KO-106).
  "projects.creationStatus",
  "projects.retryCreation",
  "projects.setContentLanguage",
  "projects.people",
  "sync.status",
  "sync.retry",
  "conflicts.list",
  "conflicts.resolve",
  "functional.listEntities",
  "functional.createEntity",
  "functional.updateEntity",
  "functional.deleteEntity",
  "settings.listAiKeys",
  "settings.verifyAiKey",
  "settings.setAiKey",
  "settings.removeAiKey",
  "settings.getGithub",
  "settings.startGithubInstall",
  "settings.listGithubRepos",
];

describe("parity of the operations, oRPC routes, MCP tools and agent tools (KO-005)", () => {
  it.each([
    ["the installed modules", undefined],
    ["the example module", loadModules([example])],
  ])("serves the same set on every door with %s", (_, modules) => {
    const inventory = inventoryOf(optionsWith(modules));
    expect(parityProblems(inventory)).toEqual([]);
    const tools = inventory.operations.map((id) => id.replaceAll(".", "_"));
    expect([...inventory.mcpTools].sort()).toEqual([...tools].sort());
    expect([...inventory.agentTools].sort()).toEqual([...tools].sort());
  });

  it("covers the example module's operations and the platform's own (agent tokens, the bell, search ⌘K)", () => {
    const inventory = inventoryOf(optionsWith(loadModules([example])));
    expect(inventory.operations).toEqual(expect.arrayContaining(COVERED));
    for (const id of COVERED) {
      const tool = id.replaceAll(".", "_");
      expect(inventory.rpcRoutes, id).toContain(`/rpc/${id.replace(".", "/")}`);
      expect(inventory.mcpTools, id).toContain(tool);
      expect(inventory.agentTools, id).toContain(tool);
    }
  });

  it("fails and names a route added by hand in apps/api without an operation", () => {
    const options = optionsWith(loadModules([example]));
    const app = createApp(deps, options);
    app.post("/api/tickets/move", (c) => c.json({ moved: true }));
    const inventory = { ...inventoryOf(options), httpRoutes: httpRoutesOf(app) };

    expect(parityProblems(inventory)).toEqual([
      "Route POST /api/tickets/move is written by hand in apps/api without an operation.",
    ]);
  });

  it("fails and names an oRPC procedure added by hand next to the operations' routes", () => {
    const options = optionsWith(loadModules([example]));
    const handWritten = {
      ...operationDoorsOf(deps, options).router,
      tickets: { move: os.handler(() => ({ moved: true })) },
    };
    const inventory = { ...inventoryOf(options), rpcRoutes: rpcRoutesOf(handWritten) };
    const problems = parityProblems(inventory);

    expect(problems).toContain(
      "Route /rpc/tickets/move is written by hand in apps/api without an operation.",
    );
  });

  it("names what a door is missing, and a tool that is not an operation", () => {
    const inventory = inventoryOf(optionsWith(loadModules([example])));
    const problems = parityProblems({
      ...inventory,
      rpcRoutes: inventory.rpcRoutes.filter((route) => route !== "/rpc/example/wave"),
      mcpTools: inventory.mcpTools.filter((tool) => tool !== "example_seal"),
      agentTools: [...inventory.agentTools.filter((tool) => tool !== "example_hello"), "shell_run"],
    });

    expect(problems).toEqual([
      "Operation example.hello has no Koklo agent tool example_hello.",
      "Operation example.wave has no oRPC route /rpc/example/wave.",
      "Operation example.seal has no MCP tool example_seal.",
      "Koklo agent tool shell_run is not an operation.",
    ]);
  });

  it("names a legacy route that is no longer served or has become an operation (KO-019)", () => {
    const inventory = inventoryOf(optionsWith());
    const httpRoutes = Object.keys(HTTP_ROUTES_OUTSIDE_OPERATIONS);

    expect(
      parityProblems(inventory, { legacyRpcRoutes: ["/rpc/llm/list", "/rpc/me/get"], httpRoutes }),
    ).toEqual([
      "Legacy route /rpc/llm/list is no longer served: remove it from LEGACY_RPC_ROUTES.",
      "Legacy route /rpc/me/get is now an operation: remove it from LEGACY_RPC_ROUTES.",
    ]);
  });

  it("serves no hand-written route any more, and explains each HTTP exception (KO-019)", () => {
    expect(LEGACY_RPC_ROUTES).toEqual([]);
    for (const reason of Object.values(HTTP_ROUTES_OUTSIDE_OPERATIONS)) {
      expect(reason.length).toBeGreaterThan(10);
    }
  });
});
